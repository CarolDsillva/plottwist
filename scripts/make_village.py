"""Generate a big fictional village: about 150 people, 60+ plots, 200 documents.

    python scripts/make_village.py --seed 7 --out packets/in-village

The same seed always writes the same files. Most plots have an ordinary, valid history
(partitions, sales, gifts, loans that get repaid, inheritances that all heirs sign).
Hidden among them, at plots chosen by the seed:
  - five planted problems (double sale, power of attorney used after death, unpaid loan,
    an heir who never signed, an oversold split plot);
  - spelling variants: the same person written differently, with the same father's or
    husband's name (the matcher should suggest these);
  - decoys: different people with the same or similar names but different fathers
    (the matcher must not match these).
planted.json records where they went. Only the tests read it; the rules never do.
Everything is fictional.
"""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

from casekit import ROOT, Case, write_index

PLACE = "Kerekodi"

MALE = ["Ramaiah", "Kalappa", "Siddappa", "Manjunath", "Nagaraj", "Basavaraj", "Mallikarjun",
        "Shivanna", "Hanumanthappa", "Chandrashekar", "Mahadev", "Puttaswamy", "Ningappa",
        "Thimmaiah", "Venkatesh", "Prakash", "Suresh", "Ravi", "Girish", "Mohan", "Anand",
        "Lokesh", "Harish", "Raghu", "Srinivas", "Gangadhar", "Rangappa", "Doddaiah",
        "Chikkanna", "Krishnappa", "Muniyappa", "Byregowda", "Javaregowda", "Honnappa",
        "Kempaiah", "Sannaiah", "Lingaraju", "Shankar", "Umesh", "Yogesh"]
FEMALE = ["Lakshmamma", "Gowramma", "Sharada", "Kavya", "Savitha", "Yashoda", "Nagamma",
          "Parvathi", "Shantha", "Jayamma", "Sumitra", "Rukmini", "Bhagya", "Pushpa", "Leela",
          "Kamala", "Anasuya", "Girija", "Hemavathi", "Meenakshi", "Sowmya", "Rathnamma",
          "Chennamma", "Puttamma", "Sarojamma"]
# How a clerk might write the same name differently.
VARIANT = {"Lakshmamma": "Lakshmama", "Ramaiah": "Ramayya", "Siddappa": "Sidappa",
           "Venkatesh": "Venkatesha", "Basavaraj": "Basavaraju", "Manjunath": "Manjunatha",
           "Nagaraj": "Nagaraju", "Shivanna": "Sivanna", "Gowramma": "Gauramma",
           "Sharada": "Sharadha", "Savitha": "Savita", "Parvathi": "Parvati", "Shantha": "Santha",
           "Chandrashekar": "Chandrasekhar", "Mahadev": "Mahadeva", "Srinivas": "Shrinivas",
           "Hanumanthappa": "Hanumanthapa", "Puttaswamy": "Puttaswami", "Krishnappa": "Krishnapa",
           "Rathnamma": "Ratnamma", "Kempaiah": "Kempayya", "Thimmaiah": "Thimmayya"}
BANKS = ["Kerekodi Grama Bank (fictional)", "Cauvery Co-operative Society (fictional)"]


class Village:
    def __init__(self, seed: int):
        self.rng = random.Random(seed)
        self.c = Case(f"{PLACE} village: full land records, seed {seed} (fictional)", "in")
        self.n_people = 0
        self.used = set()          # (name, relative) pairs already taken
        self.planted = {"seed": seed, "problems": [], "variants": [], "decoys": [], "clean_parcels": []}
        self.banks = [self.c.person(f"bank{i}", b) for i, b in enumerate(BANKS)]
        self.deed_no = 0
        self.investors = []        # a few people who buy several plots; they never die here

    # ---- people ------------------------------------------------------------------------
    def person(self, female: bool | None = None, name: str | None = None, relative: str | None = None,
               relation: str | None = None) -> str:
        rng = self.rng
        female = rng.random() < 0.4 if female is None else female
        want_name, want_rel = name, relative
        for _ in range(500):
            n = want_name or rng.choice(FEMALE if female else MALE)
            rel = want_rel or rng.choice(MALE)
            if (n, rel) not in self.used and n != rel:
                break
            want_name = None if want_rel is None else want_name   # relax the free part first
            want_rel = None
        self.used.add((n, rel))
        self.n_people += 1
        pid = f"v{self.n_people:03d}"
        relation = relation or (rng.choice(["d/o", "w/o"]) if female else "s/o")
        return self.c.person(pid, n, relation=relation, relative=rel)

    def _party(self, pid: str) -> dict:
        return next(p for p in self.c.facts["parties"] if p["id"] == pid)

    def variant_of(self, pid: str) -> str | None:
        """A second record for the same person: name spelled differently, same relative."""
        p = self._party(pid)
        if p["name"] not in VARIANT:
            return None
        self.n_people += 1
        vid = f"v{self.n_people:03d}"
        self.c.person(vid, VARIANT[p["name"]], **p["clues"])
        self.planted["variants"].append({"a": pid, "b": vid, "names": [p["name"], VARIANT[p["name"]]]})
        return vid

    def children(self, parent: str, k: int) -> list[str]:
        out = []
        for _ in range(k):
            female = self.rng.random() < 0.5
            out.append(self.person(female=female, relative=self._party(parent)["name"],
                                   relation="d/o" if female else "s/o"))
        return out

    # ---- documents ---------------------------------------------------------------------
    def date(self, year: int) -> str:
        return f"{year}-{self.rng.randint(1, 12):02d}-{self.rng.randint(1, 28):02d}"

    def deed(self, type_, year, frm, to, parcel=None, **kw) -> str:
        self.deed_no += 1
        did = f"d{self.deed_no:03d}"
        self.c.deed(did, type_, self.date(year), frm, to, parcel,
                    doc_no=f"KRK-{year}-{self.deed_no:04d}", **kw)
        return did

    def die(self, pid: str, year: int) -> None:
        assert pid not in self.investors, "investors own other plots; they must not die"
        self.c.death(pid, self.date(year))

    def buyer(self, exclude: str | None = None) -> str:
        """Villages are small: a third of buyers are one of a few people who buy several plots."""
        pool = [b for b in self.investors if b != exclude]
        if self.rng.random() < 0.35 and len(pool) >= 4:
            return self.rng.choice(pool)
        b = self.person()
        if len(self.investors) < 12 and self.rng.random() < 0.3:
            self.investors.append(b)
        return b

    # ---- an ordinary, valid history for one parcel --------------------------------------
    def normal_history(self, cid: str, owner: str, year: int, variants: bool) -> None:
        rng = self.rng
        for _ in range(rng.randint(1, 3)):
            if year > 2022:
                break
            step = rng.random()
            if step < 0.25:                                # loan taken and repaid
                bank = rng.choice(self.banks)
                lien = self.deed("Lien", year, [owner], [bank], cid)
                year += rng.randint(2, 6)
                self.deed("LienRelease", year, [bank], [owner], cid, releases=lien)
            elif step < 0.45 and year < 2010 and owner not in self.investors:             # owner dies, all heirs inherit, then sell
                heirs = self.children(owner, rng.randint(2, 3))
                self.die(owner, year + 1)
                self.c.heirs(owner, heirs)
                year += rng.randint(2, 4)
                self.deed("Inheritance", year, [owner], heirs, cid)
                year += rng.randint(1, 5)
                buyer = self.buyer()
                self.deed("Sale", year, heirs, [buyer], cid)
                owner = buyer
            elif step < 0.55:                             # gift to a son or daughter
                kin = self.children(owner, 1)[0]
                self.deed("Gift", year, [owner], [kin], cid)
                owner = kin
            else:                                         # plain sale
                buyer = self.buyer(exclude=owner)
                # sometimes the buyer's name is spelled differently when they later sell
                later = self.variant_of(buyer) if variants and rng.random() < 0.5 else None
                self.deed("Sale", year, [owner], [buyer], cid)
                owner = buyer
                if later:
                    year += rng.randint(1, 4)
                    nxt = self.buyer(exclude=buyer)
                    self.deed("Sale", year, [later], [nxt], cid, note="Seller's name as written by the clerk.")
                    owner = nxt
            year += rng.randint(2, 8)

    # ---- the planted problems ----------------------------------------------------------
    def plant(self, kind: str, cid: str, owner: str, year: int) -> None:
        rng = self.rng
        rec = {"kind": kind, "parcel": cid}
        if kind == "double_sale":
            a, b = self.person(), self.person()
            rec["deeds"] = [self.deed("Sale", year, [owner], [a], cid),
                            self.deed("Sale", year + rng.randint(2, 5), [owner], [b], cid)]
            rec["rule"] = "R2"
        elif kind == "poa_after_death":
            agent = self.person()
            poa = self.deed("POA", year, [owner], [agent])
            self.die(owner, year + 2)
            rec["deeds"] = [poa, self.deed("Sale", year + 4, [agent], [self.person()], cid, under_poa=poa)]
            rec["rule"] = "R3"
        elif kind == "unpaid_loan":
            lien = self.deed("Lien", year, [owner], [rng.choice(self.banks)], cid)
            rec["deeds"] = [lien, self.deed("Sale", year + 3, [owner], [self.person()], cid)]
            rec["rule"] = "R5"
        elif kind == "heir_not_signed":
            heirs = self.children(owner, 2)
            self.die(owner, year)
            self.c.heirs(owner, heirs)
            rec["deeds"] = [self.deed("Sale", year + 2, [heirs[0]], [self.person()], cid)]
            rec["heir"] = heirs[1]
            rec["rule"] = "R7"
        self.planted["problems"].append(rec)

    def split_parcel(self, number: int, year: int, oversold: bool) -> None:
        """A plot carved into pieces. Valid: the pieces fit. Oversold: they add up to more."""
        rng = self.rng
        owner = self.person(female=False)
        whole = 12000 if oversold else rng.choice([9000, 12000, 15000, 18000])
        pieces = [5000, 5000, 4000] if oversold else [whole // (k := rng.randint(2, 3))] * k
        cid = self.c.parcel(f"c{number}", str(number), PLACE, whole)
        self.deed("Partition", year, [self.person(female=False)], [owner], cid, area=whole)
        deeds = []
        for i, area in enumerate(pieces, 1):
            sub = self.c.parcel(f"c{number}_{i}", f"{number}/{i}", PLACE, area, parent=cid)
            buyer = self.person()
            deeds.append(self.deed("Sale", year + 1 + i, [owner], [buyer], sub, area=area))
            if not oversold:
                self.normal_history(sub, buyer, year + 4 + i, variants=False)
                self.planted["clean_parcels"].append(sub)
        if oversold:
            self.planted["problems"].append({"kind": "oversold_split", "parcel": cid, "deeds": deeds,
                                             "rule": "R4"})
        else:
            self.planted["clean_parcels"].append(cid)

    def add_decoys(self) -> None:
        """Different people, same or similar name, different father: must never be matched."""
        rng = self.rng
        people = [p for p in self.c.facts["parties"] if "clues" in p and p["name"] in VARIANT]
        for p in rng.sample(people, min(8, len(people))):
            other = rng.choice([m for m in MALE if m != p["clues"]["relative"]])
            name = VARIANT[p["name"]] if rng.random() < 0.5 else p["name"]
            if (name, other) in self.used:
                continue
            d = self.person(female=p["clues"]["relation"] != "s/o", name=name, relative=other,
                            relation=p["clues"]["relation"])
            n = 200 + len(self.planted["decoys"])
            cid = self.c.parcel(f"c{n}", f"{n}/1", PLACE, 4800)
            self.deed("Partition", rng.randint(1990, 2005), [self.person(female=False)], [d], cid)
            self.planted["clean_parcels"].append(cid)
            self.planted["decoys"].append({"a": p["id"], "b": d, "names": [p["name"], name]})

    # ---- the whole village -------------------------------------------------------------
    def build(self) -> None:
        rng = self.rng
        numbers = rng.sample(range(10, 160), 42)
        problem_at = dict(zip(rng.sample(range(35), 4),
                              ["double_sale", "poa_after_death", "unpaid_loan", "heir_not_signed"]))
        oversold_at = rng.randrange(35, 42)
        for i, number in enumerate(numbers):
            year = rng.randint(1972, 1998)
            if i >= 35:                                   # the last seven are split plots
                self.split_parcel(number, year, oversold=(i == oversold_at))
                continue
            cid = self.c.parcel(f"c{number}", f"{number}/{rng.randint(1, 4)}", PLACE,
                                rng.randrange(2400, 30000, 100))
            owner = self.person()
            self.deed(rng.choice(["Partition", "Sale"]), year, [self.person(female=False)], [owner], cid)
            if i in problem_at:
                self.plant(problem_at[i], cid, owner, year + rng.randint(3, 10))
            else:
                self.normal_history(cid, owner, year + rng.randint(2, 6), variants=True)
                self.planted["clean_parcels"].append(cid)
        self.add_decoys()
        # the sale being checked: the current owner of an ordinary plot offers it
        target = rng.choice([p for p in self.planted["clean_parcels"]
                             if not any(x["id"] == p for x in self.c.facts["parcels"] if x.get("parent") is None
                                        and any(y.get("parent") == p for y in self.c.facts["parcels"]))])
        last = [d for d in self.c.facts["deeds"] if d.get("parcel") == target][-1]
        self.c.offer(last["grantees"][0], target)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--out", default=str(ROOT / "packets" / "in-village"))
    args = ap.parse_args()
    v = Village(args.seed)
    v.build()
    out = Path(args.out)
    v.c.write(out)
    (out / "planted.json").write_text(json.dumps(v.planted, indent=2) + "\n", encoding="utf-8")
    if out.parent == ROOT / "packets":
        write_index(out.parent)
    f = v.c.facts
    print(f"wrote {out}: {len(f['parties'])} people, {len(f['parcels'])} plots, "
          f"{len(f['deeds'])} documents, {len(f['pages'])} pages")


if __name__ == "__main__":
    main()
