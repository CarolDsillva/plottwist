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
    facts = _facts("clean")
    facts["deeds"][-1]["date"] = None
    return facts


def _split_plot_without_an_area():
    facts = _facts("split-plot")
    for item in facts["parcels"] + facts["deeds"]:
        if item.get("parcel", item["id"]) == "s88_1":
            item["extent_sqft"] = None
    return facts


# Which checks each packet should raise: exact sets, so every check is shown
# both firing (where listed) and staying quiet (everywhere else).
CASES = {
    "clean": (lambda: _facts("clean"), set()),
    "hosakere": (lambda: _facts("hosakere"), {"R3", "R5", "R6", "R7"}),
    "split-plot": (lambda: _facts("split-plot"), {"R1", "R2", "R4"}),
    "clean, one date missing": (_clean_without_a_date, {"R0"}),
}


@pytest.mark.parametrize("case", CASES)
def test_packet_raises_exactly_its_planted_problems(case, tmp_path):
    make, expected = CASES[case]
    _, rules = _run(make(), tmp_path)
    assert rules == expected


@pytest.mark.parametrize("rule", ["R0", "R1", "R2", "R3", "R4", "R5", "R6", "R7"])
def test_every_check_fires_somewhere_and_not_on_clean(rule):
    assert any(rule in expected for _, expected in CASES.values())
    assert rule not in CASES["clean"][1]


def test_clean_packet_has_no_problems(tmp_path):
    flags, _ = _rules("clean", tmp_path)
    assert flags == []
    assert verdict(flags) == "NO PROBLEMS FOUND"


def test_hosakere_finds_the_four_planted_problems(tmp_path):
    flags, rules = _rules("hosakere", tmp_path)
    assert rules == {"R3", "R5", "R6", "R7"}
    assert verdict(flags) == "STOP"


def test_r4_adds_up_the_plots(tmp_path):
    flags, _ = _rules("split-plot", tmp_path)
    (r4,) = [f for f in flags if f["rule"] == "R4"]
    assert r4["severity"] == "high"
    assert "16000 sq ft" in r4["summary"] and "12000 sq ft" in r4["summary"]
    assert {"p01", "p03", "p04", "p05"} <= set(r4["pages"])


def test_r4_missing_area_is_cant_check_not_a_guess(tmp_path):
    flags, _ = _run(_split_plot_without_an_area(), tmp_path)
    r4 = [f for f in flags if f["rule"] == "R4"]
    assert [f["severity"] for f in r4] == ["cant_check"]
    assert r4[0]["summary"].startswith("Can't check")


@pytest.mark.parametrize("packet", ["hosakere", "split-plot"])
def test_every_flag_cites_a_page(packet, tmp_path):
    flags, _ = _rules(packet, tmp_path)
    assert flags and all(f["pages"] for f in flags)


# --- HTML report -------------------------------------------------------------

def test_report_links_every_cited_page_and_carries_the_warnings(tmp_path):
    import shutil

    from plottwist.checks import check
    from plottwist.report import render

    shutil.copytree(ROOT / "hosakere", tmp_path / "hosakere")
    result = check(tmp_path / "hosakere")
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

    shutil.copytree(ROOT / "clean", tmp_path / "clean")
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
    src = json.loads((ROOT / "hosakere" / "facts.json").read_text())
    src["deaths"][0]["date"] = None
    d = tmp_path / "nodeath"
    shutil.copytree(ROOT / "hosakere", d)
    (d / "facts.json").write_text(json.dumps(src))
    flags = run_checks(load(d, tmp_path / "p.rl"))
    r0 = [f for f in flags if f["rule"] == "R0"]
    assert len(r0) == 1 and "date of death is missing" in r0[0]["summary"]
    assert not {"R3", "R7"} & {f["rule"] for f in flags}


def test_every_deed_a_finding_points_at_exists(tmp_path):
    for packet in ("hosakere", "split-plot"):
        shutil.copytree(ROOT / packet, tmp_path / packet)
        from plottwist.checks import check
        r = check(tmp_path / packet)
        ids = {c["id"] for c in r["chain"] if c["kind"] == "deed"}
        for f in r["flags"]:
            assert f["deeds"], f"{f['rule']} points at no document"
            assert set(f["deeds"]) <= ids


def _hosakere_without_death_date():
    facts = _facts("hosakere")
    facts["deaths"][0]["date"] = None
    return facts


GRAPH_CASES = {
    "clean": lambda: _facts("clean"),
    "hosakere": lambda: _facts("hosakere"),
    "split-plot": lambda: _facts("split-plot"),
    "hosakere, death date missing": _hosakere_without_death_date,
}


@pytest.mark.parametrize("case", GRAPH_CASES)
def test_every_finding_points_at_nodes_in_the_graph(case, tmp_path):
    """The graph view lights up flag['nodes'] and draws flag['missing']: all must exist."""
    from plottwist.checks import check
    d = tmp_path / "packet"
    shutil.copytree(ROOT / ("clean" if case == "clean" else case.split(",")[0]), d)
    (d / "facts.json").write_text(json.dumps(GRAPH_CASES[case]()))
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
    if r["flags"] and case != "hosakere, death date missing":
        assert any(f["missing"] for f in r["flags"])
