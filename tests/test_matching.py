"""The same-person matcher: name + identity clues + a shared plot, never a name alone."""
import json
import shutil
from pathlib import Path

import pytest
import relate

from plottwist.checks import check
from plottwist.loader import build_graph
from plottwist.matching import compare_clue, name_sim, suggest
from plottwist.regions import pack
from plottwist.schema import Packet

ROOT = Path(__file__).resolve().parents[1] / "packets"


def _facts(name):
    return json.loads((ROOT / name / "facts.json").read_text(encoding="utf-8"))


def _check(facts, tmp_path, src="ke-double-sale"):
    d = tmp_path / "case"
    shutil.copytree(ROOT / src, d)
    (d / "facts.json").write_text(json.dumps(facts), encoding="utf-8")
    return check(d)


def _rules(result):
    return sorted(f["rule"] for f in result["flags"])


def _suggestions(facts):
    with relate.connect(":memory:") as db:
        build_graph(db, Packet.model_validate(facts))
        return suggest(db, pack(facts["region"]))


def _second_sale_signed_as_variant():
    """ke-double-sale, but the second transfer spells the seller 'Njeri W. Kamau'."""
    f = _facts("ke-double-sale")
    f["parties"].append({"id": "njeri2", "name": "Njeri W. Kamau", "clues": {"surnames": "Kamau"}})
    next(d for d in f["deeds"] if d["id"] == "d2016")["grantors"] = ["njeri2"]
    return f


# --- the similarity measure -------------------------------------------------------------

@pytest.mark.parametrize("a, b", [("Lakshmamma", "Lakshmama"), ("Gowramma", "Gauramma"),
                                  ("Njeri W. Kamau", "Njeri Wanjiru Kamau"),
                                  ("Njeri Kamau", "Njeri Wanjiru Kamau")])
def test_spelling_variants_are_alike(a, b):
    assert name_sim(a, b) >= 0.75


@pytest.mark.parametrize("a, b", [("Kevin J. Ellis", "Margaret A. Ellis"),
                                  ("Joseph Kamau", "Njeri Wanjiru Kamau"),
                                  ("Ramesh", "Suresh")])
def test_different_given_names_are_not_alike(a, b):
    assert name_sim(a, b) < 0.75


def test_region_clues():
    us = {c["key"]: c for c in pack("us")["name_clues"]}
    ke = {c["key"]: c for c in pack("ke")["name_clues"]}
    inn = {c["key"]: c for c in pack("in")["name_clues"]}
    assert compare_clue(us["suffix"], {"suffix": "Jr"}, {"suffix": "Sr"}) == "conflict"
    assert compare_clue(us["middle"], {"middle": "R"}, {"middle": "Robert"}) == "same"
    assert compare_clue(us["middle"], {"middle": "R"}, {"middle": "T"}) == "conflict"
    assert compare_clue(ke["surnames"], {"surnames": "Kamau"}, {"surnames": "Wanjiru Kamau"}) == "same"
    assert compare_clue(ke["surnames"], {"surnames": "Ouma"}, {"surnames": "Kamau"}) is None
    assert compare_clue(inn["relative"], {"relative": "Siddappa"}, {"relative": "Sidappa"}) == "same"
    assert compare_clue(inn["relative"], {"relative": "Ravi"}, {"relative": "Honnappa"}) == "conflict"
    assert compare_clue(inn["relative"], {}, {"relative": "Ravi"}) is None


# --- suggestions in real cases ------------------------------------------------------------

def test_the_small_cases_raise_no_same_person_questions():
    for case in sorted(p.name for p in ROOT.iterdir() if p.name != "in-village" and (p / "facts.json").exists()):
        assert _suggestions(_facts(case)) == [], case


def test_us_jr_and_sr_on_the_same_lot_are_never_matched():
    f = _facts("us-clean")
    f["parties"] += [{"id": "jr", "name": "John R. Mercer", "clues": {"middle": "R", "suffix": "Jr"}},
                     {"id": "sr", "name": "John R. Mercer", "clues": {"middle": "R", "suffix": "Sr"}}]
    d = f["deeds"][-1]
    d["grantees"] = ["jr"]
    f["deeds"].append({**d, "id": "gift", "type": "Gift", "doc_no": "G-1", "date": "2023-01-05",
                       "grantors": ["jr"], "grantees": ["sr"]})
    assert _suggestions(f) == []


def test_a_name_alone_is_not_enough():
    """Same spelling, no clue, no shared plot: not suggested."""
    f = _facts("us-clean")
    f["parties"].append({"id": "twin", "name": f["parties"][0]["name"]})
    assert _suggestions(f) == []


def test_a_variant_with_clue_and_shared_plot_is_suggested_with_reasons():
    (m,) = _suggestions(_second_sale_signed_as_variant())
    assert {m["a"], m["b"]} == {"njeri", "njeri2"}
    text = " ".join(m["reasons"])
    assert "Names are alike" in text and "Same surnames" in text and "Title" not in text
    assert "on the papers for" in text and m["deeds"]


# --- the user's answer is stored in the graph and changes the result -----------------------

def test_answer_same_reveals_the_double_sale(tmp_path):
    f = _second_sale_signed_as_variant()
    before = _check(f, tmp_path)
    assert _rules(before) == ["R6"]                      # a question, not a verdict
    f["identity"] = [{"a": "njeri", "b": "njeri2", "same": True}]
    after = _check(f, tmp_path / "2")
    assert _rules(after) == ["R2"]
    (r2,) = after["flags"]
    assert "also written Njeri W. Kamau" in r2["summary"] and r2["severity"] == "high"


def test_same_person_answers_chain(tmp_path):
    """A = C and C = B, both confirmed: A and B are one owner, so the double sale shows."""
    f = _second_sale_signed_as_variant()
    f["parties"].append({"id": "njeri3", "name": "N. W. Kamau", "clues": {"surnames": "Kamau"}})
    f["identity"] = [{"a": "njeri", "b": "njeri3", "same": True},
                     {"a": "njeri3", "b": "njeri2", "same": True}]
    after = _check(f, tmp_path)
    assert _rules(after) == ["R2"]                       # no question about a pair already linked


def test_answer_not_same_removes_the_question_and_flags_the_unknown_seller(tmp_path):
    f = _second_sale_signed_as_variant()
    f["identity"] = [{"a": "njeri2", "b": "njeri", "same": False}]
    after = _check(f, tmp_path)
    assert _rules(after) == ["R1"]                       # then no document gave it to njeri2
    assert "Njeri W. Kamau" in after["flags"][0]["summary"]


def test_answers_are_edges_in_the_graph(tmp_path):
    f = _second_sale_signed_as_variant()
    f["identity"] = [{"a": "njeri", "b": "njeri2", "same": True, "note": "same ID card"}]
    with relate.connect(":memory:") as db:
        build_graph(db, Packet.model_validate(f))
        rows = list(db.execute("MATCH (a)-[r:SAME_AS]->(b) RETURN a.id AS a, b.id AS b, r.note AS note"))
    assert [dict(r) for r in rows] == [{"a": "njeri", "b": "njeri2", "note": "same ID card"}]


def test_cli_answer_updates_the_case_and_rechecks(tmp_path, capsys):
    from plottwist.cli import main
    d = tmp_path / "case"
    shutil.copytree(ROOT / "ke-double-sale", d)
    (d / "facts.json").write_text(json.dumps(_second_sale_signed_as_variant()), encoding="utf-8")
    assert main(["answer", str(d), "njeri", "njeri2", "same", "--note", "same ID card"]) == 0
    assert "R2:" in capsys.readouterr().out
    saved = json.loads((d / "facts.json").read_text(encoding="utf-8"))
    assert saved["identity"] == [{"a": "njeri", "b": "njeri2", "same": True, "note": "same ID card"}]
    assert main(["answer", str(d), "njeri2", "njeri", "different"]) == 0      # replaces, not adds
    assert len(json.loads((d / "facts.json").read_text(encoding="utf-8"))["identity"]) == 1
