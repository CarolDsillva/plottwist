"""Edge cases with expected results written out by hand (not just "Python and the browser agree").

The point of most of these: show where Plot Twist can't reach a reliable conclusion, and that it
says so (a finding, "can't check", or a gap in "What the papers cover") instead of looking clean.
"""
import copy
import json
from pathlib import Path

import pytest
import relate

from plottwist.checks import coverage, run_checks, verdict
from plottwist.loader import build_graph
from plottwist.matching import suggest
from plottwist.regions import pack
from plottwist.schema import Packet

ROOT = Path(__file__).resolve().parents[1] / "packets"


def _facts(name):
    return json.loads((ROOT / name / "facts.json").read_text(encoding="utf-8"))


def _run(facts):
    """Build the graph in memory; return (rules hit, verdict, coverage by area, flags)."""
    with relate.connect(":memory:") as db:
        build_graph(db, Packet.model_validate(facts))
        flags = run_checks(db)
        cov = {c["area"]: c for c in coverage(db)}
    return sorted({f["rule"] for f in flags}), verdict(flags), cov, flags


# --- heirs ------------------------------------------------------------------------------

def test_an_heir_left_off_the_list_is_not_seen_and_the_heirs_row_says_not_verified():
    """R7 can only check heirs who are entered. Drop Kavya from the heirship list and the
    sale looks clean: the coverage row must not call the heir list 'supplied'."""
    f = _facts("in-heir-missing")
    f["heirs"] = [h for h in f["heirs"] if h["heir"] != "kavya"]
    rules, result, cov, _ = _run(f)
    assert rules == [] and result == "NO PROBLEMS FOUND"
    assert cov["Heirs"]["status"] == "unverified"
    assert "cannot tell whether the list names every heir" in cov["Heirs"]["detail"]


def test_no_heirs_entered_for_a_dead_owner_is_a_gap_and_the_sale_is_still_questioned():
    f = _facts("in-heir-missing")
    f["heirs"] = []
    rules, result, cov, flags = _run(f)
    assert cov["Heirs"]["status"] == "partial" and "Ramaiah" in cov["Heirs"]["detail"]
    # Without the heirship papers nothing shows how Suresh came to own the land.
    assert rules == ["R1"] and result == "STOP"
    assert "Suresh" in flags[0]["summary"]


def test_a_sale_signed_by_every_heir_after_the_death_is_not_flagged():
    """False-positive guard: a transfer after a death is fine when all recorded heirs sign."""
    f = _facts("in-heir-missing")
    next(d for d in f["deeds"] if d["id"] == "d2019")["grantors"] = ["suresh", "kavya"]
    rules, result, _, _ = _run(f)
    assert rules == [] and result == "NO PROBLEMS FOUND"


# --- incomplete papers ------------------------------------------------------------------

def test_a_history_with_its_first_link_missing_is_not_clean():
    """Drop the deed that gave Samuel Park the lot: his later sale is now unexplained."""
    f = _facts("us-clean")
    f["deeds"] = [d for d in f["deeds"] if d["id"] != "d2004"]
    rules, result, cov, flags = _run(f)
    assert rules == ["R1"] and result == "STOP"
    assert "Samuel Park" in flags[0]["summary"]
    assert cov["Ownership history"]["status"] == "unverified"


def test_a_clean_result_still_lists_what_was_never_supplied():
    """us-clean has no death records. NO PROBLEMS FOUND must come with that gap named."""
    rules, result, cov, _ = _run(_facts("us-clean"))
    assert result == "NO PROBLEMS FOUND"
    assert cov["Death records"]["status"] == "not_supplied"
    assert cov["Ownership history"]["status"] == "unverified"
    assert all(c["status"] in {"supplied", "partial", "not_supplied", "unverified", "not_needed"} for c in cov.values())


def test_no_loan_records_is_a_gap_not_a_pass():
    _, _, cov, _ = _run(_facts("in-heir-missing"))
    assert cov["Loans on the land"]["status"] == "not_supplied"


@pytest.mark.parametrize("what", ["date", "area"])
def test_missing_dates_and_areas_give_cant_check_and_a_coverage_gap(what):
    if what == "date":
        f = _facts("us-clean")
        f["deeds"][-1]["date"] = None
        expected_rule = "R0"
    else:
        f = _facts("in-oversold-split")
        for item in f["parcels"] + f["deeds"]:
            if item.get("parcel", item["id"]) == "s88_1":
                item["area"] = None
        expected_rule = "R4"
    rules, _, cov, flags = _run(f)
    assert expected_rule in rules
    assert any(x["severity"] == "cant_check" for x in flags)
    assert cov["Dates and areas"]["status"] == "partial"


# --- provenance -------------------------------------------------------------------------

def test_a_fact_pointing_at_a_page_that_does_not_exist_is_refused():
    f = _facts("us-clean")
    f["deeds"][0]["page"] = "p999"
    assert "deed d2004: unknown page p999" in Packet.model_validate(f).check_references()


@pytest.mark.parametrize("packet", sorted(p.name for p in ROOT.iterdir() if (p / "facts.json").is_file()))
def test_every_serious_finding_cites_a_source_page(packet):
    _, _, cov, flags = _run(_facts(packet))
    for fl in flags:
        if fl["severity"] == "high":
            assert fl["pages"], f"{packet}: {fl['rule']} has no source page"
    assert cov["Source pages"]["status"] == "supplied"


# --- names ------------------------------------------------------------------------------

def test_same_name_different_father_is_never_suggested_even_on_the_same_plot():
    f = _facts("in-heir-missing")
    f["parties"].append({"id": "suresh2", "name": "Suresh", "clues": {"relation": "s/o", "relative": "Nagaraj"}})
    next(d for d in f["deeds"] if d["id"] == "d2019")["grantees"] = ["prakash", "suresh2"]
    with relate.connect(":memory:") as db:
        build_graph(db, Packet.model_validate(f))
        pairs = {frozenset((s["a"], s["b"])) for s in suggest(db, pack("in"))}
    assert frozenset(("suresh", "suresh2")) not in pairs


def test_same_name_same_father_is_asked_about_not_merged():
    f = _facts("in-heir-missing")
    f["parties"].append({"id": "suresh2", "name": "Sureshh", "clues": {"relation": "s/o", "relative": "Ramaiah"}})
    next(d for d in f["deeds"] if d["id"] == "d2019")["grantees"] = ["prakash", "suresh2"]
    rules, _, _, flags = _run(f)
    r6 = [x for x in flags if x["rule"] == "R6"]
    assert len(r6) == 1 and r6[0]["severity"] == "medium"      # a question, never a verdict on its own


# --- subdivision ------------------------------------------------------------------------

def _two_level_split():
    """Survey 88 -> 88/1 -> 88/1A and 88/1B. 88/1 has 6000 sq ft; 8000 sq ft is sold out of it."""
    f = _facts("in-oversold-split")
    f["parcels"] = [p for p in f["parcels"] if p["id"] != "s88_3"]
    f["deeds"] = [d for d in f["deeds"] if d["id"] != "d2015"]
    page = f["deeds"][1]["page"]
    f["parcels"] += [{"id": f"s88_1{x}", "parcel_id": f"88/1{x.upper()}", "place": "Doddahalli", "area": 4000,
                      "parent": "s88_1", "page": f["parcels"][1]["page"]} for x in "ab"]
    f["parties"] += [{"id": "mallesh", "name": "Mallesh", "clues": {"relation": "s/o", "relative": "Hanumappa"}},
                     {"id": "nandini", "name": "Nandini", "clues": {"relation": "d/o", "relative": "Shivappa"}}]
    f["deeds"] += [
        {"id": "d2016", "type": "Sale", "doc_no": "2016-0001", "date": "2016-01-01", "grantors": ["asha"],
         "grantees": ["mallesh"], "parcel": "s88_1a", "area": 4000, "page": page},
        {"id": "d2017", "type": "Sale", "doc_no": "2017-0001", "date": "2017-01-01", "grantors": ["asha"],
         "grantees": ["nandini"], "parcel": "s88_1b", "area": 4000, "page": page}]
    f["proposed_sale"] = {"seller": "nandini", "parcel": "s88_1b", "page": f["proposed_sale"]["page"]}
    return f


def test_overselling_two_subdivision_levels_down_is_found():
    f = _two_level_split()
    assert Packet.model_validate(f).check_references() == []
    rules, result, _, flags = _run(f)
    assert rules == ["R4"] and result == "STOP"
    assert "Survey No. 88/1," in flags[0]["summary"] and "8000" in flags[0]["summary"]


def test_a_buyer_of_a_sub_sub_plot_is_an_owner_for_r1():
    """Nandini got 88/1B from Asha, who got 88/1 from Girish: no 'seller never owned it'."""
    f = copy.deepcopy(_two_level_split())
    for d in f["deeds"]:
        if d["id"] == "d2017":
            d["area"] = 2000                     # within 88/1, so only ownership is in question
    f["parcels"][-1]["area"] = 2000
    rules, result, _, _ = _run(f)
    assert rules == [] and result == "NO PROBLEMS FOUND"


# --- the record of checks inside packet.rl ------------------------------------------------

def test_every_check_run_is_kept_in_packet_rl(tmp_path):
    """packet.rl is rebuilt from facts.json on each check, but earlier runs are carried over:
    the file is an append-only record of what was checked, when, and what it found."""
    import shutil
    from plottwist.checks import check, read_history
    d = tmp_path / "case"
    shutil.copytree(ROOT / "in-heir-missing", d)
    (d / "packet.rl").unlink(missing_ok=True)
    first = check(d)
    # Kavya's release turns up; the next run is clean, and the first run is still on record.
    f = json.loads((d / "facts.json").read_text(encoding="utf-8"))
    next(x for x in f["deeds"] if x["id"] == "d2019")["grantors"] = ["suresh", "kavya"]
    (d / "facts.json").write_text(json.dumps(f), encoding="utf-8")
    second = check(d)
    runs = read_history(d / "packet.rl")
    assert (first["run"], second["run"]) == (1, 2)
    assert [r["verdict"] for r in runs] == ["STOP", "NO PROBLEMS FOUND"]
    assert [fl["rule"] for fl in runs[0]["flags"]] == ["R7"]
    assert runs[0]["flags"][0]["pages"] == ["p003", "p004"]     # links to source pages survive the rebuild
    with relate.connect(str(d / "packet.rl"), read_only=True) as db:
        assert list(db.execute("MATCH (r:Run) RETURN count(r) AS n"))[0]["n"] == 2
