import json
import shutil
from pathlib import Path

import pytest

from plottwist.checks import run_checks, verdict
from plottwist.loader import load

ROOT = Path(__file__).resolve().parents[1] / "packets"


def _facts(packet):
    return json.loads((ROOT / packet / "facts.json").read_text())


def _run(facts, tmp_path):
    """Load a facts dict into a fresh Relate file and run every check."""
    (tmp_path / "facts.json").write_text(json.dumps(facts))
    flags = run_checks(load(tmp_path, tmp_path / "packet.rl"))
    return flags, {f["rule"] for f in flags}


def _rules(packet, tmp_path):
    return _run(_facts(packet), tmp_path)


def _clean_without_a_date():
    facts = _facts("us-clean")
    facts["deeds"][-1]["date"] = None
    return facts


def _split_plot_without_an_area():
    facts = _facts("in-oversold-split")
    for item in facts["parcels"] + facts["deeds"]:
        if item.get("parcel", item["id"]) == "s88_1":
            item["area"] = None
    return facts


# The small sample cases: each one plants exactly one problem (rule) or none.
SMALL = {
    "us-clean": set(),
    "us-impersonated-seller": {"R8"},
    "us-poa-after-death": {"R3"},
    "in-heir-missing": {"R7"},
    "in-oversold-split": {"R4"},
    "ke-double-sale": {"R2"},
    "ke-unpaid-loan": {"R5"},
}


def test_first_sample_shows_heir_never_signed_and_oversold_split(tmp_path):
    """The first sample in the browser (packets/index.json, US) and India's first sample both show
    Plot Twist's two own checks."""
    for packet in ("us-heir-and-split", "in-heir-and-split"):
        (tmp_path / packet).mkdir()
        flags, rules = _rules(packet, tmp_path / packet)
        assert rules == {"R4", "R7"} and verdict(flags) == "STOP", packet


@pytest.mark.parametrize("packet", SMALL)
def test_small_case_finds_its_planted_problem(packet, tmp_path):
    flags, rules = _rules(packet, tmp_path)
    assert SMALL[packet] <= rules
    if not SMALL[packet]:
        assert flags == [] and verdict(flags) == "NO PROBLEMS FOUND"
    else:
        assert verdict(flags) in ("STOP", "ASK YOUR LAWYER")


def test_the_small_cases_cover_every_region():
    assert {json.loads((ROOT / p / "facts.json").read_text())["region"] for p in SMALL} == {"us", "in", "ke"}


def test_a_missing_date_gives_cant_check(tmp_path):
    flags, rules = _run(_clean_without_a_date(), tmp_path)
    assert rules == {"R0"} and verdict(flags) == "INCOMPLETE"


def test_r4_adds_up_the_plots(tmp_path):
    flags, _ = _rules("in-oversold-split", tmp_path)
    (r4,) = [f for f in flags if f["rule"] == "R4"]
    assert r4["severity"] == "high"
    assert "16000 sq ft" in r4["summary"] and "12000 sq ft" in r4["summary"]


def test_r4_split_that_adds_up_exactly_is_not_flagged(tmp_path):
    """The same split without the third plot: 6000 + 6000 out of 12000 sq ft. Nothing oversold."""
    f = _facts("in-oversold-split")
    f["parcels"] = [p for p in f["parcels"] if p["id"] != "s88_3"]
    f["deeds"] = [d for d in f["deeds"] if d["id"] != "d2015"]
    f["proposed_sale"] = {**f["proposed_sale"], "seller": "bhaskar", "parcel": "s88_2"}
    flags, rules = _run(f, tmp_path)
    assert "R4" not in rules and verdict(flags) == "NO PROBLEMS FOUND"


def test_r4_missing_area_is_cant_check_not_a_guess(tmp_path):
    flags, _ = _run(_split_plot_without_an_area(), tmp_path)
    r4 = [f for f in flags if f["rule"] == "R4"]
    assert [f["severity"] for f in r4] == ["cant_check"]
    assert r4[0]["summary"].startswith("Can't check")


@pytest.mark.parametrize("packet", [p for p, r in SMALL.items() if r])
def test_the_planted_flag_cites_a_page(packet, tmp_path):
    flags, _ = _rules(packet, tmp_path)
    planted = [f for f in flags if f["rule"] in SMALL[packet]]
    assert planted and all(f["pages"] for f in planted)


# --- HTML report -------------------------------------------------------------

def test_report_links_every_cited_page_and_carries_the_warnings(tmp_path):
    import shutil

    from plottwist.checks import check
    from plottwist.report import render

    shutil.copytree(ROOT / "us-poa-after-death", tmp_path / "case")
    result = check(tmp_path / "case")
    html = render(result)
    assert "STOP" in html
    assert "Fictional sample" in html
    assert "not legal advice" in html
    for f in result["flags"]:
        for p in f["pages"]:
            assert f'href="#{p}"' in html and f'id="{p}"' in html
    for f in result["flags"]:
        assert f"Check {f['rule']}" in html
    assert "title is clear" not in html.lower()


def test_clean_report_says_no_problems_found(tmp_path):
    import shutil

    from plottwist.checks import check
    from plottwist.report import render

    shutil.copytree(ROOT / "us-clean", tmp_path / "clean")
    html = render(check(tmp_path / "clean"))
    assert "NO PROBLEMS FOUND" in html and "not legal advice" in html


def test_report_escapes_document_text(tmp_path):
    from plottwist.report import render

    result = {"name": "<script>x</script>", "fictional": True, "rules_version": "t",
              "verdict": "NO PROBLEMS FOUND", "flags": [],
              "pages": {"p1": {"id": "p1", "file": "a.md", "excerpt": "e", "text": "<b>hi</b>"}}}
    html = render(result)
    assert "<script>x</script>" not in html and "&lt;b&gt;hi&lt;/b&gt;" in html


def test_missing_death_date_says_cant_check(tmp_path):
    src = json.loads((ROOT / "us-poa-after-death" / "facts.json").read_text())
    src["deaths"][0]["date"] = None
    d = tmp_path / "nodeath"
    shutil.copytree(ROOT / "us-poa-after-death", d)
    (d / "facts.json").write_text(json.dumps(src))
    flags = run_checks(load(d, tmp_path / "p.rl"))
    r0 = [f for f in flags if f["rule"] == "R0"]
    assert len(r0) == 1 and "date of death is missing" in r0[0]["summary"]
    assert not {"R3", "R7"} & {f["rule"] for f in flags}


def test_every_deed_a_finding_points_at_exists(tmp_path):
    for packet in [p for p, r in SMALL.items() if r]:
        shutil.copytree(ROOT / packet, tmp_path / packet)
        from plottwist.checks import check
        r = check(tmp_path / packet)
        ids = {c["id"] for c in r["chain"] if c["kind"] == "deed"}
        for f in r["flags"]:
            assert f["deeds"], f"{f['rule']} points at no document"
            assert set(f["deeds"]) <= ids


def _poa_without_death_date():
    facts = _facts("us-poa-after-death")
    facts["deaths"][0]["date"] = None
    return facts


GRAPH_CASES = {**{p: (p, lambda p=p: _facts(p)) for p in SMALL},
               "death date missing": ("us-poa-after-death", _poa_without_death_date)}


@pytest.mark.parametrize("case", GRAPH_CASES)
def test_every_finding_points_at_nodes_in_the_graph(case, tmp_path):
    """The graph view lights up flag['nodes'] and draws flag['missing']: all must exist."""
    from plottwist.checks import check
    d = tmp_path / "packet"
    src, make = GRAPH_CASES[case]
    shutil.copytree(ROOT / src, d)
    (d / "facts.json").write_text(json.dumps(make()))
    r = check(d)
    ids = {g["id"] for g in r["graph"] if g["kind"] == "node"}
    assert None not in ids
    for g in r["graph"]:
        if g["kind"] == "edge":
            assert g["source"] in ids and g["target"] in ids
    for f in r["flags"]:
        assert f["nodes"], f"{f['rule']} lights up nothing"
        assert set(f["nodes"]) <= ids, f["rule"]
        for m in f["missing"]:
            assert m["from"] in ids and (m["to"] is None or m["to"] in ids) and m["label"]
    # Rules about a link that should exist draw it; R0/R2/R4 are about dates, counts and sums.
    for f in r["flags"]:
        if f["rule"] in {"R1", "R3", "R5", "R6", "R7", "R8"}:
            assert f["missing"], f["rule"]


def test_cli_and_report_use_the_packets_region_words(tmp_path, capsys):
    from plottwist.checks import check
    from plottwist.cli import main
    from plottwist.report import render
    shutil.copytree(ROOT / "ke-unpaid-loan", tmp_path / "ke")
    assert main(["check", str(tmp_path / "ke")]) in (0, 1)
    assert "Region: Kenya" in capsys.readouterr().out
    html = render(check(tmp_path / "ke"))
    assert "Kenya (example registration section)" in html
    assert '"Lien": "Charge"' in html          # the timeline names documents the Kenyan way
