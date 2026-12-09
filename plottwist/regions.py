"""Region packs: every local word, parcel-number format and name-matching clue.

The rules in plottwist/rules/ are neutral. A pack in regions/<id>.json says how a parcel is
labelled, what each document type is called, the area unit, and which extra name clues
(father's name, middle name, surnames) help tell people apart.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

REGIONS_DIR = Path(__file__).resolve().parents[1] / "regions"


def available() -> list[str]:
    return sorted(p.stem for p in REGIONS_DIR.glob("*.json"))


@lru_cache(maxsize=None)
def pack(region: str) -> dict:
    path = REGIONS_DIR / f"{region}.json"
    if not path.is_file():
        raise ValueError(f"Unknown region '{region}'. Known: {', '.join(available())}")
    return json.loads(path.read_text(encoding="utf-8"))


def parcel_label(region: str, parcel_id: str, place: str) -> str:
    return pack(region)["parcel_label"].format(parcel_id=parcel_id, place=place)
