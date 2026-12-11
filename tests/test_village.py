"""The generated village: every planted problem is found where it was planted.

planted.json is written by scripts/make_village.py for these tests only. The rules never
read it, so passing here means the rules found the problems on their own.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from plottwist.checks import check

ROOT = Path(__file__).resolve().parents[1]
VILLAGE = ROOT / "packets" / "in-village"


@pytest.fixture(scope="module")
def village(tmp_path_factory):
    d = tmp_path_factory.mktemp("v") / "in-village"
    shutil.copytree(VILLAGE, d)
    return check(d), json.loads((VILLAGE / "planted.json").read_text(encoding="utf-8"))


def _about(flag, parcel):
    """A flag is about a parcel if it lights up that parcel or one of its plots."""
    return any(n == parcel or n.startswith(parcel + "_") for n in flag["nodes"])


def test_the_village_is_big_and_fictional(village):
    result, _ = village
    facts = json.loads((VILLAGE / "facts.json").read_text(encoding="utf-8"))
    assert result["fictional"] is True
    assert len(facts["deeds"]) >= 180 and len(facts["parcels"]) >= 55 and len(facts["parties"]) >= 150
    assert all(p.get("clues", {}).get("relation") in ("s/o", "d/o", "w/o")
               for p in facts["parties"] if not p["id"].startswith("bank"))
    for page in (VILLAGE / "pages").glob("*.md"):
        assert "FICTIONAL SAMPLE DOCUMENT" in page.read_text(encoding="utf-8"), page.name


def test_every_planted_problem_is_found_at_its_plot(village):
    result, planted = village
    assert len(planted["problems"]) == 5
    for p in planted["problems"]:
        hits = [f for f in result["flags"] + result["elsewhere"] if f["rule"] == p["rule"] and _about(f, p["parcel"])]
        assert hits, f"{p['kind']} planted at {p['parcel']} was not found"
        assert set(p["deeds"]) <= {d for f in hits for d in f["deeds"]}


def test_clean_plots_raise_no_high_flag(village):
    """Spelling variants become "same person?" questions (medium), never a STOP."""
    result, planted = village
    for f in result["flags"] + result["elsewhere"]:
        parcels = {n for n in f["nodes"] if n.startswith("c")}
        clean = {n for n in parcels if any(n == c or n.startswith(c + "_") for c in planted["clean_parcels"])}
        if clean and clean == parcels:
            assert f["severity"] != "high", f["summary"]


def _groups(pairs):
    """Planted spelling variants, joined into one group per real person."""
    group = {}
    for p in pairs:
        g = group.get(p["a"], {p["a"]}) | group.get(p["b"], {p["b"]})
        for x in g:
            group[x] = g
    return group


def test_every_spelling_variant_is_suggested_and_nothing_else(village):
    result, planted = village
    group = _groups(planted["variants"])
    # Every suggestion is a MAYBE_SAME edge; a pair of names already asked about waits its turn.
    asked = [(g["source"], g["target"]) for g in result["graph"] if g["rel"] == "MAYBE_SAME"]
    for a, b in asked:
        assert b in group.get(a, set()), f"{a} and {b} are different people but were suggested"
    asked_keys = {frozenset(x) for x in asked}
    for v in planted["variants"]:
        assert frozenset((v["a"], v["b"])) in asked_keys, v["names"]


def test_look_alike_names_of_different_people_are_never_suggested(village):
    result, planted = village
    asked = {frozenset((g["source"], g["target"])) for g in result["graph"] if g["rel"] == "MAYBE_SAME"}
    assert len(planted["decoys"]) >= 5
    for d in planted["decoys"]:
        assert frozenset((d["a"], d["b"])) not in asked, d["names"]


def test_the_generator_is_reproducible(tmp_path):
    out = tmp_path / "again"
    subprocess.run([sys.executable, str(ROOT / "scripts" / "make_village.py"), "--seed", "7",
                    "--out", str(out)], check=True, capture_output=True)
    for name in ("facts.json", "planted.json"):
        assert (out / name).read_bytes() == (VILLAGE / name).read_bytes(), name


def test_problems_on_other_plots_do_not_stop_the_plot_being_checked(village):
    """Survey No. 118/1 is offered. The five planted problems sit on other plots, so they are listed
    under "elsewhere" and must not make it STOP, unless one of them is on its chain."""
    result, planted = village
    offered = json.loads((VILLAGE / "facts.json").read_text(encoding="utf-8"))["proposed_sale"]["parcel"]
    on_chain = [p for p in planted["problems"] if p["parcel"] == offered or offered.startswith(p["parcel"] + "_")]
    assert not on_chain                                   # the planted problems are all elsewhere
    assert result["verdict"] != "STOP"
    assert not any(f["severity"] == "high" for f in result["flags"])
    assert {p["rule"] for p in planted["problems"]} <= {f["rule"] for f in result["elsewhere"]}


def test_each_pair_of_names_is_asked_once(village):
    """Two record pairs that read the same (same names and clues, in either order) are one question."""
    result, _ = village
    facts = json.loads((VILLAGE / "facts.json").read_text(encoding="utf-8"))
    who = {p["id"]: (p["name"], tuple(sorted(p.get("clues", {}).items()))) for p in facts["parties"]}
    seen = [frozenset((who[f["missing"][0]["from"]], who[f["missing"][0]["to"]]))
            for f in result["flags"] + result["elsewhere"] if f["rule"] == "R6"]
    assert len(seen) == len(set(seen))


def test_same_person_questions_list_where_each_record_appears(village):
    """Every R6 question shows each record's documents with pages, so even identical names differ."""
    result, _ = village
    r6 = [f for f in result["flags"] + result["elsewhere"] if f["rule"] == "R6"]
    assert r6
    for f in r6:
        assert f["pages"], f["summary"]
        assert any(s.startswith("Record 1") for s in f["steps"]) and any(s.startswith("Record 2") for s in f["steps"])
