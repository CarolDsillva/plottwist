"""Drafts: facts an AI assistant *proposes* from a document, waiting for a person to confirm.

A draft is a browser case file (the shape "Export JSON" writes) with one extra part,
`proposals`: facts read from documents that nobody has confirmed yet. The checks never see
them. They run only on `facts`, and a fact moves from `proposals` to `facts` only when a person
accepts it in the browser (web/views/proposals.js). So the verdict still comes from fixed Cypher
on facts a person confirmed; the AI only saves typing.

Every proposed fact cites the page it was read from, and that page's full text travels in the
draft (`pageText`), so the person can check each fact against the words it came from.

Drafts live in their own folder (default: drafts/ at the repo root, ignored by git).
Nothing here reads or writes packets/.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from .schema import Packet

DEFAULT_DRAFTS = Path(__file__).resolve().parents[1] / "drafts"
REGIONS = Path(__file__).resolve().parents[1] / "regions"
KINDS = ("parties", "parcels", "deeds", "deaths", "heirs")
ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")


def region_pack(region: str) -> dict:
    path = REGIONS / f"{region}.json"
    if not re.fullmatch(r"[a-z]{2}", region or "") or not path.is_file():
        known = sorted(p.stem for p in REGIONS.glob("*.json"))
        raise ValueError(f"Unknown region {region!r}. Known regions: {', '.join(known)}")
    return json.loads(path.read_text(encoding="utf-8"))


def _path(root: Path, draft: str) -> Path:
    if not ID.fullmatch(draft or ""):
        raise ValueError(f"Bad draft id {draft!r}: use the id start_draft returned")
    path = root / f"{draft}.json"
    if not path.is_file():
        raise ValueError(f"No draft called {draft!r}")
    return path


def _empty() -> dict:
    return {"pages": [], "parcels": [], "parties": [], "deeds": [], "deaths": [], "heirs": []}


def _save(path: Path, data: dict) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)


def waiting(data: dict) -> int:
    """Facts a person still has to accept or reject (people, plots and pages come along with them)."""
    p = data["proposals"]
    return sum(len(p[k]) for k in ("deeds", "deaths", "heirs")) + (1 if p.get("proposed_sale") else 0)


def start(root: Path, title: str, region: str) -> dict:
    """Create an empty draft case. Returns its id and what the region calls things."""
    pack = region_pack(region)
    title = (title or "").strip()
    if not title:
        raise ValueError("Give the draft a title, for example 'Plot near the lake'")
    root.mkdir(parents=True, exist_ok=True)
    base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40] or "draft"
    draft, n = base, 2
    while (root / f"{draft}.json").exists():
        draft, n = f"{base}-{n}", n + 1
    facts = {"name": title, "fictional": False, "region": region, "proposed_sale": None,
             **_empty(), "identity": []}
    _save(root / f"{draft}.json", {"plottwist_case": 1, "id": f"draft-{draft}", "title": title,
                                   "region": region, "source": None, "facts": facts, "pageText": {},
                                   "proposals": {**_empty(), "proposed_sale": None}})
    return {"draft": draft, "file": str(root / f"{draft}.json"), "region": pack["name"],
            "area_unit": pack["area_unit"], "parcel_label": pack["parcel_label"],
            "parcel_id_example": pack["parcel_id_example"],
            "name_clues": {c["key"]: c["label"] for c in pack["name_clues"]}}


def _without_page(x: dict) -> dict:
    return {k: v for k, v in x.items() if k != "page"}


def propose(root: Path, draft: str, document_name: str, document_text: str, excerpt: str,
            facts: dict) -> dict:
    """Add one document's text and the facts read from it. All or nothing: on any problem
    the draft is left as it was and the error lists what to fix."""
    path = _path(root, draft)
    data = json.loads(path.read_text(encoding="utf-8"))
    text = (document_text or "").strip()
    if not text:
        raise ValueError("document_text is empty: pass the document's text, so the person can check each fact against it")
    squash = lambda s: re.sub(r"\s+", " ", s).strip().lower()   # noqa: E731
    if not excerpt or squash(excerpt) not in squash(text):
        raise ValueError("excerpt must be words copied from document_text (the line the facts come from)")
    unknown = set(facts or {}) - set(KINDS) - {"proposed_sale"}
    if unknown:
        raise ValueError(f"Can't propose {sorted(unknown)}: only {', '.join(KINDS)} and proposed_sale. "
                         "'Same person?' answers are for the person, not the assistant.")

    confirmed, props = data["facts"], data["proposals"]
    taken = {p["id"] for p in confirmed["pages"] + props["pages"]}
    n = len(taken) + 1
    while f"p{n:03}" in taken:
        n += 1
    page = f"p{n:03}"
    name = re.sub(r"[^A-Za-z0-9._ -]+", "", document_name or "").strip() or "document"
    new = {"pages": [{"id": page, "file": name, "excerpt": excerpt.strip()}], **{k: [] for k in KINDS}}
    problems = []
    for kind in KINDS:
        before = confirmed[kind] + props[kind]
        by_id = {x["id"]: x for x in before if "id" in x}
        for item in (facts or {}).get(kind) or []:
            item = dict(item)
            if kind != "parties":
                item["page"] = page
            if "id" in item and item["id"] in by_id:
                # A later document may name a known plot or person with fewer details (a deed
                # rarely repeats a plot's area). Only a detail that disagrees is refused.
                known = _without_page(by_id[item["id"]])
                if any(known.get(k) != v for k, v in _without_page(item).items()):
                    problems.append(f"{kind[:-1]} {item['id']!r} is already in the draft with other details: "
                                    "reuse it exactly, or give the new one another id")
                continue                     # named again in a later document: already there
            if "id" not in item and any(_without_page(x) == _without_page(item) for x in before):
                continue
            new[kind].append(item)
    sale = (facts or {}).get("proposed_sale")
    if sale:
        if props.get("proposed_sale") or confirmed.get("proposed_sale"):
            problems.append("the draft already has the sale being checked")
        sale = {**sale, "page": page}

    merged = {**confirmed, "proposed_sale": sale or props.get("proposed_sale") or confirmed.get("proposed_sale")}
    for kind in ("pages", *KINDS):
        merged[kind] = confirmed[kind] + props[kind] + new[kind]
    try:
        problems += Packet.model_validate(merged).check_references()
    except Exception as e:                   # pydantic says which field is wrong
        problems.append(f"these facts don't fit the case format: {e}")
    if problems:
        raise ValueError("Nothing was added. Fix these and try again:\n- " + "\n- ".join(problems))

    for kind in ("pages", *KINDS):
        props[kind] += new[kind]
    if sale:
        props["proposed_sale"] = sale
    data["pageText"][page] = text
    _save(path, data)
    added = {k: len(v) for k, v in new.items() if v and k != "pages"}
    if sale:
        added["proposed_sale"] = 1
    return {"draft": draft, "page": page, "added": added, "waiting_for_a_person": waiting(data),
            "file": str(path)}


def show(root: Path, draft: str) -> dict:
    path = _path(root, draft)
    data = json.loads(path.read_text(encoding="utf-8"))
    return {"draft": draft, "title": data["title"], "region": data["region"],
            "proposals": data["proposals"], "waiting_for_a_person": waiting(data), "file": str(path)}
