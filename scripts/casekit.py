"""Write a fictional case folder (facts.json + one page per document).

Used by scripts/make_samples.py (the small cases) and scripts/make_village.py (the big village).
Every page starts with the FICTIONAL SAMPLE DOCUMENT banner. Local words come from the
region pack, so the same case code works for any region.
"""
from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from plottwist.regions import pack, parcel_label  # noqa: E402

BANNER = ("**FICTIONAL SAMPLE DOCUMENT.** Made up for Plot Twist. Every person, place and number "
          "is invented. Not a real record.")


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40]


class Case:
    def __init__(self, name: str, region: str):
        self.region = region
        self.pack = pack(region)
        self.facts = {"name": name, "fictional": True, "region": region, "proposed_sale": None,
                      "pages": [], "parcels": [], "parties": [], "deeds": [], "deaths": [], "heirs": []}
        self.texts: dict[str, tuple[str, str, list[str]]] = {}  # page id -> (file, title, body lines)
        self._names = {}
        self._labels = {}

    # ---- pages -------------------------------------------------------------------------
    def _page(self, title: str, lines: list[str], date: str | None = None) -> str:
        n = len(self.facts["pages"]) + 1
        pid = f"p{n:03d}"
        file = f"pages/{n:03d}-{_slug(title)}.md"
        self.facts["pages"].append({"id": pid, "file": file, "excerpt": lines[0]})
        self.texts[pid] = (file, title, lines)
        return pid

    def _who(self, ids: list[str]) -> str:
        return " and ".join(self._names[i] for i in ids)

    def _describe(self, pid: str) -> str:
        """Name plus the region's identity clues, as it would be written on a document."""
        p = next(x for x in self.facts["parties"] if x["id"] == pid)
        c = p.get("clues", {})
        if self.region == "in" and c.get("relative"):
            return f"{p['name']} {c.get('relation', 's/o')} {c['relative']}"
        return p["name"]

    # ---- facts -------------------------------------------------------------------------
    def person(self, pid: str, name: str, **clues: str) -> str:
        self.facts["parties"].append({"id": pid, "name": name, **({"clues": clues} if clues else {})})
        self._names[pid] = name
        return pid

    def parcel(self, cid: str, parcel_id: str, place: str, area=None, parent: str | None = None,
               note: str | None = None) -> str:
        label = parcel_label(self.region, parcel_id, place)
        self._labels[cid] = label
        unit = self.pack["area_unit"]
        lines = [f"{label} measures {area:,} {unit}." if area is not None else f"{label}: area not stated."]
        if parent:
            lines.append(f"It was carved out of {self._labels[parent]}.")
        if note:
            lines.append(note)
        title = ("Subdivision plan " if parent else "Parcel record ") + parcel_id
        page = self._page(title, lines)
        self.facts["parcels"].append({"id": cid, "parcel_id": parcel_id, "place": place, "area": area,
                                      "parent": parent, "page": page})
        return cid

    def deed(self, did: str, type_: str, date: str | None, frm: list[str], to: list[str],
             parcel: str | None = None, *, doc_no: str | None = None, area=None, under_poa=None,
             revokes=None, releases=None, note: str | None = None) -> str:
        kind = self.pack["deed_types"][type_]
        unit = self.pack["area_unit"]
        land = self._labels.get(parcel, "")
        signers = " and ".join(self._describe(p) for p in frm)
        takers = " and ".join(self._describe(p) for p in to)
        lines = {
            "Sale": f"{signers} sells {land} to {takers}.",
            "Gift": f"{signers} gives {land} to {takers} as a gift.",
            "Partition": f"{signers} divides family land; {land} goes to {takers}.",
            "Release": f"{signers} gives up any share in {land} in favour of {takers}.",
            "Inheritance": f"{land} passes from the late {signers} to {takers}.",
            "POA": f"{signers} appoints {takers} to sign documents on their behalf.",
            "Revocation": f"{signers} cancels the power of attorney given earlier.",
            "Lien": f"{signers} pledges {land} as security for a loan from {takers}.",
            "LienRelease": f"{signers} confirms the loan secured on {land} is fully repaid.",
        }
        body = [lines[type_]]
        if area is not None:
            body.append(f"Area: {area:,} {unit}.")
        if under_poa:
            agent = next(d for d in self.facts["deeds"] if d["id"] == under_poa)
            body.append(f"Signed by {self._who(agent['grantees'])} under the power of attorney "
                        f"({agent['doc_no'] or agent['id']}).")
        if note:
            body.append(note)
        doc_no = doc_no or f"{(date or 'XXXX')[:4]}-{len(self.facts['deeds']) + 1:04d}"
        body.append(f"Recorded at the {self.pack['terms']['registry']} as {doc_no}"
                    + (f" on {date}." if date else ", date not legible."))
        page = self._page(f"{kind} {doc_no}", body)
        d = {"id": did, "type": type_, "doc_no": doc_no, "date": date, "grantors": frm, "grantees": to,
             "parcel": parcel, "area": area, "under_poa": under_poa, "revokes": revokes,
             "releases": releases, "page": page}
        self.facts["deeds"].append({k: v for k, v in d.items() if v is not None or k in ("date",)})
        return did

    def death(self, pid: str, date: str | None) -> None:
        page = self._page(f"Death record {self._names[pid]}",
                          [f"{self._describe(pid)} died on {date}." if date else
                           f"{self._describe(pid)} has died; the date is not given."])
        self.facts["deaths"].append({"party": pid, "date": date, "page": page})

    def heirs(self, of: str, heirs: list[str]) -> None:
        page = self._page(f"Heirs of {self._names[of]}",
                          [f"The legal heirs of the late {self._describe(of)} are: "
                           + ", ".join(self._describe(h) for h in heirs) + "."])
        self.facts["heirs"].extend({"heir": h, "of": of, "page": page} for h in heirs)

    def offer(self, seller: str, parcel: str, note: str | None = None) -> None:
        lines = [f"{self._describe(seller)} offers {self._labels[parcel]} for sale."]
        if note:
            lines.append(note)
        page = self._page("Sale offer being checked", lines)
        self.facts["proposed_sale"] = {"seller": seller, "parcel": parcel, "page": page}

    # ---- output ------------------------------------------------------------------------
    def write(self, out: Path, banner: str = BANNER) -> None:
        if out.exists():
            shutil.rmtree(out)
        (out / "pages").mkdir(parents=True)
        (out / "facts.json").write_text(json.dumps(self.facts, indent=2, ensure_ascii=False) + "\n",
                                        encoding="utf-8")
        for file, title, lines in self.texts.values():
            text = f"{banner}\n\n# {title}\n\n" + "\n\n".join(lines) + "\n"
            (out / file).write_text(text, encoding="utf-8")


# The browser can't list folders, so the home screen reads this index. Order: the default
# case first, then by region and name. tests/test_no_hardcoding.py checks it is up to date.
FIRST = "in-heir-and-split"   # India first; shows both R7 and R4 (the guided demo stays on in-heir-missing)


def index_entries(packets: Path) -> list[dict]:
    out = []
    for f in sorted(packets.glob("*/facts.json")):
        facts = json.loads(f.read_text(encoding="utf-8"))
        out.append({"id": f.parent.name, "region": facts.get("region", "in"), "name": facts["name"],
                    "documents": len(facts["deeds"]), "people": len(facts["parties"]),
                    "big": len(facts["deeds"]) > 50})
    return sorted(out, key=lambda e: (e["id"] != FIRST, e["region"], e["big"], e["id"]))


def write_index(packets: Path) -> None:
    (packets / "index.json").write_text(json.dumps(index_entries(packets), indent=2) + "\n",
                                        encoding="utf-8")

