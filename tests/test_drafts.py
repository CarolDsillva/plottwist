"""Drafts: an assistant proposes facts from documents; only facts a person accepts are checked."""
import hashlib
import json
import shutil
from pathlib import Path

import pytest

from plottwist import drafts
from plottwist.checks import check

ROOT = Path(__file__).resolve().parents[1]
PACKETS = ROOT / "packets"
CASE = PACKETS / "in-heir-missing"

KAL = {"id": "kalappa", "name": "Kalappa", "clues": {"relation": "s/o", "relative": "Doddaiah"}}
RAM = {"id": "ramaiah", "name": "Ramaiah", "clues": {"relation": "s/o", "relative": "Kalappa"}}
SUR = {"id": "suresh", "name": "Suresh", "clues": {"relation": "s/o", "relative": "Ramaiah"}}
KAV = {"id": "kavya", "name": "Kavya", "clues": {"relation": "d/o", "relative": "Ramaiah"}}
PRA = {"id": "prakash", "name": "Prakash", "clues": {"relation": "s/o", "relative": "Nagaraj"}}
S47 = {"id": "s47", "parcel_id": "47/2", "place": "Doddahalli", "area": 10890}

# What an assistant would propose from each page of the in-heir-missing sample.
READINGS = [
    ("001-parcel-record-47-2.md", "Survey No. 47/2, Doddahalli measures 10,890 sq ft.", {"parcels": [S47]}),
    ("002-partition-deed-1994-0001.md", "goes to Ramaiah s/o Kalappa",
     {"parties": [KAL, RAM], "parcels": [S47],
      "deeds": [{"id": "d1994", "type": "Partition", "doc_no": "1994-0001", "date": "1994-05-01",
                 "grantors": ["kalappa"], "grantees": ["ramaiah"], "parcel": "s47"}]}),
    ("003-death-record-ramaiah.md", "Ramaiah s/o Kalappa died on 2016-02-02.",
     {"parties": [RAM], "deaths": [{"party": "ramaiah", "date": "2016-02-02"}]}),
    ("004-heirs-of-ramaiah.md", "Suresh s/o Ramaiah, Kavya d/o Ramaiah",
     {"parties": [RAM, SUR, KAV], "heirs": [{"heir": "suresh", "of": "ramaiah"}, {"heir": "kavya", "of": "ramaiah"}]}),
    ("005-sale-deed-2019-0002.md", "Suresh s/o Ramaiah sells Survey No. 47/2, Doddahalli to Prakash s/o Nagaraj.",
     {"parties": [SUR, PRA], "parcels": [S47],
      "deeds": [{"id": "d2019", "type": "Sale", "doc_no": "2019-0002", "date": "2019-03-11",
                 "grantors": ["suresh"], "grantees": ["prakash"], "parcel": "s47"}]}),
    ("006-sale-offer-being-checked.md", "Prakash s/o Nagaraj offers Survey No. 47/2, Doddahalli for sale.",
     {"parties": [PRA], "proposed_sale": {"seller": "prakash", "parcel": "s47"}}),
]


def _text(name):
    return (CASE / "pages" / name).read_text(encoding="utf-8")


def _fingerprint():
    return {p.as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(PACKETS.rglob("*")) if p.is_file()}


def _accept_all(data):
    """What the browser does when a person accepts every proposal."""
    f, p = data["facts"], data["proposals"]
    for kind in ("pages", *drafts.KINDS):
        f[kind] += p[kind]
        p[kind] = []
    f["proposed_sale"], p["proposed_sale"] = p["proposed_sale"], None
    return f


def _read_all(tmp_path):
    d = drafts.start(tmp_path, "Plot 47/2", "in")["draft"]
    for name, excerpt, facts in READINGS:
        drafts.propose(tmp_path, d, name, _text(name), excerpt, facts)
    return d, json.loads((tmp_path / f"{d}.json").read_text(encoding="utf-8"))


def _check_facts(facts, tmp_path):
    case = tmp_path / "case"
    case.mkdir(exist_ok=True)
    (case / "facts.json").write_text(json.dumps(facts), encoding="utf-8")
    return check(case)


def test_reading_the_sample_pages_rebuilds_the_case_and_the_same_verdict(tmp_path):
    before = _fingerprint()
    _, data = _read_all(tmp_path)
    assert data["facts"]["deeds"] == [] and drafts.waiting(data) == 6      # 2 deeds, 1 death, 2 heirs, the sale
    assert len(data["proposals"]["parties"]) == 5 and len(data["proposals"]["parcels"]) == 1
    assert data["pageText"]["p005"].startswith("**FICTIONAL SAMPLE DOCUMENT.**")

    assert _fingerprint() == before                                         # packets/ untouched
    original = shutil.copytree(CASE, tmp_path / "original")                 # check() writes packet.rl
    got, want = _check_facts(_accept_all(data), tmp_path), check(original)
    assert got["verdict"] == want["verdict"] == "STOP"
    assert [f["rule"] for f in got["flags"]] == [f["rule"] for f in want["flags"]] == ["R7"]


def test_proposals_are_not_checked_until_accepted(tmp_path):
    _, data = _read_all(tmp_path)
    assert _check_facts(data["facts"], tmp_path)["flags"] == []


def test_a_broken_reference_adds_nothing(tmp_path):
    d = drafts.start(tmp_path, "x", "in")["draft"]
    path = tmp_path / f"{d}.json"
    before = path.read_text(encoding="utf-8")
    with pytest.raises(ValueError, match="Nothing was added"):
        drafts.propose(tmp_path, d, "deed.md", "Suresh sells 47/2 to Prakash.", "Suresh sells 47/2",
                       {"deeds": [{"id": "d1", "type": "Sale", "grantors": ["suresh"], "grantees": ["prakash"], "parcel": "s47"}]})
    assert path.read_text(encoding="utf-8") == before


def test_the_excerpt_must_come_from_the_document(tmp_path):
    d = drafts.start(tmp_path, "x", "in")["draft"]
    with pytest.raises(ValueError, match="excerpt"):
        drafts.propose(tmp_path, d, "a.md", "Ramaiah died on 2016-02-02.", "Ramaiah died in 2015", {"parties": [RAM]})


def test_the_assistant_cannot_answer_same_person_or_reuse_an_id_differently(tmp_path):
    d = drafts.start(tmp_path, "x", "in")["draft"]
    with pytest.raises(ValueError, match="Same person"):
        drafts.propose(tmp_path, d, "a.md", "Ramaiah", "Ramaiah", {"identity": [{"a": "x", "b": "y", "same": True}]})
    drafts.propose(tmp_path, d, "a.md", "Ramaiah s/o Kalappa", "Ramaiah", {"parties": [RAM]})
    other = {**RAM, "clues": {"relation": "s/o", "relative": "Someone"}}
    with pytest.raises(ValueError, match="other details"):
        drafts.propose(tmp_path, d, "b.md", "Ramaiah s/o Someone", "Ramaiah", {"parties": [other]})


def test_naming_a_known_plot_or_person_with_fewer_details_is_a_reuse(tmp_path):
    # Found in the Claude Desktop check: a deed names plot 47/2 but doesn't repeat its area.
    d = drafts.start(tmp_path, "x", "in")["draft"]
    drafts.propose(tmp_path, d, "001.md", "Survey No. 47/2 measures 10,890 sq ft.", "47/2", {"parcels": [S47]})
    drafts.propose(tmp_path, d, "002.md", "Kalappa s/o Doddaiah gives 47/2 to Ramaiah.", "gives 47/2",
                   {"parties": [KAL, RAM], "parcels": [{k: v for k, v in S47.items() if k != "area"}],
                    "deeds": [{"id": "d1994", "type": "Partition", "date": "1994-05-01",
                               "grantors": ["kalappa"], "grantees": ["ramaiah"], "parcel": "s47"}]})
    drafts.propose(tmp_path, d, "003.md", "Ramaiah died.", "Ramaiah", {"parties": [{"id": "ramaiah", "name": "Ramaiah"}]})
    p = json.loads((tmp_path / f"{d}.json").read_text(encoding="utf-8"))["proposals"]
    assert [x.get("area") for x in p["parcels"]] == [10890]      # kept once, with its area
    assert [x["id"] for x in p["parties"]] == ["kalappa", "ramaiah"]
    assert p["parties"][1]["clues"] == RAM["clues"]
    with pytest.raises(ValueError, match="other details"):        # a real disagreement is still refused
        drafts.propose(tmp_path, d, "004.md", "47/2 measures 9,000 sq ft.", "47/2", {"parcels": [{**S47, "area": 9000}]})


def test_draft_ids_cannot_leave_the_drafts_folder(tmp_path):
    for bad in ("../packets/us-clean/facts", "..", "a/b", ""):
        with pytest.raises(ValueError):
            drafts.show(tmp_path, bad)
    with pytest.raises(ValueError, match="Unknown region"):
        drafts.start(tmp_path, "x", "../x")


def test_mcp_tools_write_only_to_the_drafts_folder(tmp_path, monkeypatch):
    pytest.importorskip("mcp")
    from plottwist import mcp_server as m
    monkeypatch.setattr(m, "_drafts_root", tmp_path)
    before = _fingerprint()
    d = m.start_draft("Plot 47/2", "in")["draft"]
    name, excerpt, facts = READINGS[1]
    out = m.propose_facts(d, name, _text(name), excerpt, facts)
    assert out["added"] == {"parties": 2, "parcels": 1, "deeds": 1} and out["waiting_for_a_person"] == 1
    assert m.show_draft(d)["proposals"]["deeds"][0]["page"] == out["page"]
    assert [p.name for p in tmp_path.iterdir()] == [f"{d}.json"]
    assert _fingerprint() == before
