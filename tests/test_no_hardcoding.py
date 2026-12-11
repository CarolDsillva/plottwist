"""Proof the checks are general: the Cypher never names a region's words or a sample's data."""
import json
import sys
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
CYPHER = sorted((ROOT / "plottwist" / "rules").glob("*.cypher")) + \
    sorted((ROOT / "plottwist" / "queries").glob("*.cypher"))
PACKS = sorted((ROOT / "regions").glob("*.json"))


def _code(path: Path) -> str:
    """The query text without // comments (comments may explain, code may not depend)."""
    return "\n".join(line.split("//", 1)[0] for line in path.read_text(encoding="utf-8").splitlines())


# Terms the rules are allowed to use in every region (the neutral vocabulary).
NEUTRAL = {"power of attorney", "sale", "gift", "partition", "release", "inheritance", "heir", "owner",
           "transfer"}


def _region_words() -> set[str]:
    words = set()
    for p in PACKS:
        pack = json.loads(p.read_text(encoding="utf-8"))
        words.update(w.lower() for w in pack["local_words"])
        words.update(k.lower() for k in pack["glossary"])
        words.update(v.lower() for k, v in pack["deed_types"].items() if v.lower() != k.lower())
    return words - NEUTRAL


def test_there_are_three_region_packs():
    assert [p.stem for p in PACKS] == ["in", "ke", "us"]


@pytest.mark.parametrize("path", CYPHER, ids=lambda p: p.name)
def test_rule_files_use_no_region_specific_words(path):
    text = _code(path).lower()
    found = sorted(w for w in _region_words() if re.search(rf"(?<![a-z]){re.escape(w)}(?![a-z])", text))
    assert not found, f"{path.name} uses region words {found}; move them to regions/*.json"


def test_every_sample_page_carries_the_fictional_banner():
    pages = sorted((ROOT / "packets").glob("*/pages/*.md"))
    assert len(pages) > 300
    for page in pages:
        assert "FICTIONAL SAMPLE DOCUMENT" in page.read_text(encoding="utf-8"), page


def test_packet_index_is_up_to_date():
    """The browser's home screen lists packets/index.json; rebuild it with the scripts."""
    sys.path.insert(0, str(ROOT / "scripts"))
    from casekit import index_entries
    saved = json.loads((ROOT / "packets" / "index.json").read_text(encoding="utf-8"))
    assert saved == index_entries(ROOT / "packets")
    assert saved[0]["id"] == "in-heir-and-split"   # India first; shows R7 and R4 together


def _sample_values() -> set[str]:
    """Every name, clue, parcel number, place, document number and date in the sample data."""
    values: set[str] = set()
    for f in (ROOT / "packets").glob("*/facts.json"):
        facts = json.loads(f.read_text(encoding="utf-8"))
        for p in facts["parties"]:
            values.add(p["name"])
            values.update(str(v) for v in (p.get("clues") or {}).values())
        for c in facts["parcels"]:
            values.update([c["parcel_id"], c["place"]])
        for d in facts["deeds"]:
            values.update(x for x in (d.get("doc_no"), d.get("date")) if x)
        values.update(x["date"] for x in facts["deaths"] if x.get("date"))
    # One-letter clues (a middle initial) and short relation words (s/o) can't identify a sample.
    return {v for v in values if len(v) >= 3}


def test_the_sample_data_is_big_enough_to_mean_something():
    assert len(_sample_values()) > 500


@pytest.mark.parametrize("path", CYPHER, ids=lambda p: p.name)
def test_rule_files_contain_no_sample_data(path):
    code = _code(path).lower()
    found = sorted(v for v in _sample_values()
                   if re.search(r"(?<![a-z0-9])" + re.escape(v.lower()) + r"(?![a-z0-9])", code))
    assert not found, f"{path.name} mentions sample data {found}; rules must work on any packet"


@pytest.mark.parametrize("path", CYPHER, ids=lambda p: p.name)
def test_rule_files_contain_no_date_literals(path):
    """Dates come from the documents; a rule never compares against a fixed date."""
    assert not re.search(r"\d{4}-\d{2}-\d{2}", _code(path)), path.name
