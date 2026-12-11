"""Write the 15 hold-out cases into packets/holdout/ and their expected answers into answers.json.

    python scripts/make_holdout.py

Written AFTER the rules were frozen (plottwist/rules/FROZEN.txt). The answers below are what a
careful reader of the papers should conclude; they were committed before any check was run on
these cases. scripts/run_holdout.py compares the frozen checks against them (docs/HOLDOUT.md).

Every person, place, plot number and date here is new: the script refuses to write if any name
word, place or date already appears in another packet. All of it is fictional.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from casekit import ROOT, Case

OUT = ROOT / "packets" / "holdout"
US, IN, KE = "Juniper Flats County", "Belavadi", "Karuri Springs"

CASES: dict[str, tuple] = {}   # slug -> (builder, expected rules, expected verdict, kind, what)


def case(slug, rules, verdict, kind, what):
    def wrap(fn):
        CASES[slug] = (fn, sorted(rules), verdict, kind, what)
        return fn
    return wrap


# ---- United States -------------------------------------------------------------------------
@case("us-h01-sold-twice", ["R2"], "STOP", "problem", "same owner sells the same lot to two buyers")
def _():
    c = Case("Lot 7-220, Juniper Flats County (hold-out, fictional)", "us")
    c.person("a", "Barnaby L. Pemberton", middle="L")
    c.person("o", "Marguerite E. Halvorsen", middle="E")
    c.person("b1", "Thaddeus Whitcombe")
    c.person("b2", "Prudence R. Ingram", middle="R")
    c.parcel("p", "207-220-007", US, 8400)
    c.deed("acq", "Sale", "1998-08-13", ["a"], ["o"], "p")
    c.deed("s1", "Sale", "2006-04-25", ["o"], ["b1"], "p")
    c.deed("s2", "Sale", "2011-09-07", ["o"], ["b2"], "p")
    c.offer("b2", "p")
    return c


@case("us-h02-poa-after-revocation", ["R3"], "STOP", "problem",
      "agent sells after the owner cancelled the power of attorney")
def _():
    c = Case("Lot 3-115, Juniper Flats County (hold-out, fictional)", "us")
    c.person("a", "Rosco Vance")
    c.person("o", "Delphine M. Ellsworth", middle="M")
    c.person("ag", "Corwin Lennox")
    c.person("b", "Avery J. Sutcliffe", middle="J")
    c.parcel("p", "207-115-003", US, 12100)
    c.deed("acq", "Sale", "2001-02-27", ["a"], ["o"], "p")
    c.deed("poa", "POA", "2009-10-19", ["o"], ["ag"])
    c.deed("rev", "Revocation", "2013-03-06", ["o"], ["ag"], revokes="poa")
    c.deed("s", "Sale", "2015-07-14", ["o"], ["b"], "p", under_poa="poa")
    c.offer("b", "p")
    return c


@case("us-h03-unpaid-loan", ["R5"], "ASK YOUR LAWYER", "problem",
      "a recorded loan on the lot has no release before the sale")
def _():
    c = Case("Lot 9-041, Juniper Flats County (hold-out, fictional)", "us")
    c.person("a", "Quincy Abernathy")
    c.person("o", "Augustin P. Delacroix", middle="P")
    c.person("bank", "Juniper Flats Savings (fictional)")
    c.person("b", "Ingrid Harlow")
    c.parcel("p", "207-041-009", US, 6950)
    c.deed("acq", "Sale", "2000-05-31", ["a"], ["o"], "p")
    c.deed("loan", "Lien", "2010-01-26", ["o"], ["bank"], "p")
    c.deed("s", "Sale", "2018-06-12", ["o"], ["b"], "p")
    c.offer("b", "p")
    return c


@case("us-h04-clean", [], "NO PROBLEMS FOUND", "clean", "two ordinary sales, nothing missing")
def _():
    c = Case("Lot 2-308, Juniper Flats County (hold-out, fictional)", "us")
    c.person("a", "Linnea Tremaine")
    c.person("o", "Bettina K. Castellano", middle="K")
    c.person("b", "Oakridge Ferreira")
    c.parcel("p", "207-308-002", US, 10300)
    c.deed("acq", "Sale", "1995-11-08", ["a"], ["o"], "p")
    c.deed("s", "Sale", "2012-08-23", ["o"], ["b"], "p")
    c.offer("b", "p")
    return c


@case("us-h05-loan-was-closed", [], "NO PROBLEMS FOUND", "tricky",
      "look-alike: a loan was recorded, but its release is in the papers before the sale")
def _():
    c = Case("Lot 4-512, Juniper Flats County (hold-out, fictional)", "us")
    c.person("a", "Rosalind Nakamura")
    c.person("o", "Lionel W. Fitzgerald", middle="W")
    c.person("bank", "Oakridge Valley Credit Union (fictional)")
    c.person("b", "Juniper Holloway")
    c.parcel("p", "207-512-004", US, 7700)
    c.deed("acq", "Sale", "2003-03-18", ["a"], ["o"], "p")
    c.deed("loan", "Lien", "2007-09-04", ["o"], ["bank"], "p")
    c.deed("paid", "LienRelease", "2016-02-09", ["bank"], ["o"], "p", releases="loan")
    c.deed("s", "Sale", "2019-10-15", ["o"], ["b"], "p")
    c.offer("b", "p")
    return c


# ---- India (Karnataka-style) ---------------------------------------------------------------
@case("in-h06-heir-never-signed", ["R7"], "STOP", "problem",
      "after the owner died, one of two legal heirs sold without the other")
def _():
    c = Case("Survey 63/4, Belavadi (hold-out, fictional)", "in")
    c.person("gf", "Chikkegowda", relation="s/o", relative="Thimmegowda")
    c.person("o", "Siddegowda", relation="s/o", relative="Chikkegowda")
    c.person("h1", "Manjegowda", relation="s/o", relative="Siddegowda")
    c.person("h2", "Shivamma", relation="d/o", relative="Siddegowda")
    c.person("b", "Bhuvanesh", relation="s/o", relative="Hombalaiah")
    c.parcel("p", "63/4", IN, 14520)
    c.deed("acq", "Partition", "1987-06-29", ["gf"], ["o"], "p")
    c.death("o", "2011-12-03")
    c.heirs("o", ["h1", "h2"])
    c.deed("s", "Sale", "2014-04-17", ["h1"], ["b"], "p")
    c.offer("b", "p")
    return c


@case("in-h07-oversold-split", ["R4"], "STOP", "problem",
      "three plots sold out of one survey number add up to more than it measures")
def _():
    c = Case("Survey 112, Belavadi (hold-out, fictional)", "in")
    c.person("gf", "Ninganna", relation="s/o", relative="Bommanna")
    c.person("o", "Kalegowda", relation="s/o", relative="Ninganna")
    c.person("b1", "Pushpalatha", relation="w/o", relative="Yogananda")
    c.person("b2", "Thejaswini", relation="d/o", relative="Halappa")
    c.person("b3", "Somanath", relation="s/o", relative="Eranna")
    c.parcel("p", "112", IN, 20000)
    c.parcel("p1", "112/1", IN, 9000, parent="p")
    c.parcel("p2", "112/2", IN, 7000, parent="p")
    c.parcel("p3", "112/3", IN, 6000, parent="p")
    c.deed("acq", "Partition", "1990-01-24", ["gf"], ["o"], "p", area=20000)
    c.deed("s1", "Sale", "2002-07-02", ["o"], ["b1"], "p1", area=9000)
    c.deed("s2", "Sale", "2006-11-20", ["o"], ["b2"], "p2", area=7000)
    c.deed("s3", "Sale", "2013-05-28", ["o"], ["b3"], "p3", area=6000)
    c.offer("b3", "p3")
    return c


@case("in-h08-poa-after-death", ["R3"], "STOP", "problem",
      "agent sells under a power of attorney two years after the owner died")
def _():
    c = Case("Survey 29/1, Belavadi (hold-out, fictional)", "in")
    c.person("gf", "Basappa", relation="s/o", relative="Kenchappa")
    c.person("o", "Gurusiddappa", relation="s/o", relative="Basappa")
    c.person("ag", "Revanna", relation="s/o", relative="Dyamappa")
    c.person("b", "Somashekar", relation="s/o", relative="Chikkanna")
    c.parcel("p", "29/1", IN, 8712)
    c.deed("acq", "Partition", "1983-09-12", ["gf"], ["o"], "p")
    c.deed("poa", "POA", "2004-02-16", ["o"], ["ag"])
    c.death("o", "2007-08-09")
    c.deed("s", "Sale", "2009-06-30", ["o"], ["b"], "p", under_poa="poa")
    c.offer("b", "p")
    return c


@case("in-h09-clean-all-heirs-signed", [], "NO PROBLEMS FOUND", "clean",
      "the owner died and both legal heirs signed the sale together")
def _():
    c = Case("Survey 77/2, Belavadi (hold-out, fictional)", "in")
    c.person("gf", "Kumaraswamy", relation="s/o", relative="Lingegowda")
    c.person("o", "Bheemanna", relation="s/o", relative="Kumaraswamy")
    c.person("h1", "Tejaswi", relation="s/o", relative="Bheemanna")
    c.person("h2", "Nagaveni", relation="d/o", relative="Bheemanna")
    c.person("b", "Mallamma", relation="w/o", relative="Siddalingaiah")
    c.parcel("p", "77/2", IN, 10454)
    c.deed("acq", "Partition", "1979-10-05", ["gf"], ["o"], "p")
    c.death("o", "2005-01-21")
    c.heirs("o", ["h1", "h2"])
    c.deed("s", "Sale", "2008-03-26", ["h1", "h2"], ["b"], "p")
    c.offer("b", "p")
    return c


@case("in-h10-lookalike-names", [], "NO PROBLEMS FOUND", "tricky",
      "look-alike: two women named Chandrakala with different fathers own different plots")
def _():
    c = Case("Survey 41/3, Belavadi (hold-out, fictional)", "in")
    c.person("a1", "Sharadamma", relation="w/o", relative="Byrappa")
    c.person("a2", "Lakshmidevi", relation="w/o", relative="Kempaiah")
    c.person("c1", "Chandrakala", relation="d/o", relative="Basavaiah")
    c.person("c2", "Chandrakala", relation="d/o", relative="Mahadevappa")
    c.person("b", "Kalyani", relation="w/o", relative="Ravishankar")
    c.parcel("q", "41/2", IN, 6534)
    c.parcel("p", "41/3", IN, 7405)
    c.deed("acq1", "Sale", "1993-12-14", ["a1"], ["c1"], "q")
    c.deed("acq2", "Sale", "1996-07-08", ["a2"], ["c2"], "p")
    c.deed("s", "Sale", "2010-02-03", ["c2"], ["b"], "p")
    c.offer("b", "p")
    return c


# ---- Kenya-style ---------------------------------------------------------------------------
@case("ke-h11-clean", [], "NO PROBLEMS FOUND", "clean", "a purchase and one later sale")
def _():
    c = Case("Title 3318, Karuri Springs (hold-out, fictional)", "ke")
    c.person("a", "Njoroge Kariuki", surnames="Kariuki")
    c.person("o", "Wairimu Mumbi Gitau", surnames="Mumbi Gitau")
    c.person("b", "Kiprono Kirui", surnames="Kirui")
    c.parcel("p", "3318", KE, 0.6)
    c.deed("acq", "Sale", "1999-04-06", ["a"], ["o"], "p")
    c.deed("s", "Sale", "2015-09-29", ["o"], ["b"], "p")
    c.offer("b", "p")
    return c


@case("ke-h12-heir-never-signed", ["R7"], "STOP", "problem",
      "after the owner died, one heir sold without the other heir")
def _():
    c = Case("Title 4471, Karuri Springs (hold-out, fictional)", "ke")
    c.person("a", "Gikonyo Waweru", surnames="Waweru")
    c.person("o", "Ndegwa Mbugua", surnames="Mbugua")
    c.person("h1", "Wangari Nyokabi Ndegwa", surnames="Nyokabi Ndegwa")
    c.person("h2", "Kimani Ndegwa", surnames="Ndegwa")
    c.person("b", "Chebet Jelagat", surnames="Jelagat")
    c.parcel("p", "4471", KE, 1.4)
    c.deed("acq", "Sale", "1985-07-23", ["a"], ["o"], "p")
    c.death("o", "2009-05-14")
    c.heirs("o", ["h1", "h2"])
    c.deed("s", "Sale", "2012-10-30", ["h2"], ["b"], "p")
    c.offer("b", "p")
    return c


@case("ke-h13-oversold-split", ["R4"], "STOP", "problem",
      "plots carved out of one title add up to more than the title measures")
def _():
    c = Case("Title 5902, Karuri Springs (hold-out, fictional)", "ke")
    c.person("a", "Akello Ojwang", surnames="Ojwang")
    c.person("o", "Owino Odera", surnames="Odera")
    c.person("b1", "Achola Adhiambo", surnames="Adhiambo")
    c.person("b2", "Muthoni Wanjala", surnames="Wanjala")
    c.person("b3", "Kiplagat Rotich", surnames="Rotich")
    c.parcel("p", "5902", KE, 2.0)
    c.parcel("p1", "5902/1", KE, 1.0, parent="p")
    c.parcel("p2", "5902/2", KE, 0.6, parent="p")
    c.parcel("p3", "5902/3", KE, 0.6, parent="p")
    c.deed("acq", "Sale", "1997-03-11", ["a"], ["o"], "p", area=2.0)
    c.deed("s1", "Sale", "2004-08-17", ["o"], ["b1"], "p1", area=1.0)
    c.deed("s2", "Sale", "2008-01-29", ["o"], ["b2"], "p2", area=0.6)
    c.deed("s3", "Sale", "2016-06-21", ["o"], ["b3"], "p3", area=0.6)
    c.offer("b3", "p3")
    return c


@case("ke-h14-clean-gift", [], "NO PROBLEMS FOUND", "clean", "a purchase, then a gift to a daughter")
def _():
    c = Case("Title 6120, Karuri Springs (hold-out, fictional)", "ke")
    c.person("a", "Mutua Kyalo", surnames="Kyalo")
    c.person("o", "Akoth Awino", surnames="Awino")
    c.person("d", "Nduta Awino", surnames="Awino")
    c.parcel("p", "6120", KE, 0.9)
    c.deed("acq", "Sale", "2002-11-19", ["a"], ["o"], "p")
    c.deed("g", "Gift", "2017-04-04", ["o"], ["d"], "p")
    c.offer("d", "p")
    return c


@case("ke-h15-unpaid-loan", ["R5"], "ASK YOUR LAWYER", "problem",
      "a charge to a savings society has no discharge before the sale")
def _():
    c = Case("Title 7035, Karuri Springs (hold-out, fictional)", "ke")
    c.person("a", "Kiptoo Cheruiyot", surnames="Cheruiyot")
    c.person("o", "Waithera Muthee", surnames="Muthee")
    c.person("bank", "Karuri Springs Savings Society (fictional)")
    c.person("b", "Barasa Wekesa", surnames="Wekesa")
    c.parcel("p", "7035", KE, 1.1)
    c.deed("acq", "Sale", "2001-06-05", ["a"], ["o"], "p")
    c.deed("charge", "Lien", "2013-08-27", ["o"], ["bank"], "p")
    c.deed("s", "Sale", "2020-12-01", ["o"], ["b"], "p")
    c.offer("b", "p")
    return c


def _used_elsewhere() -> tuple[set, set, set]:
    words, places, dates = set(), set(), set()
    for f in (ROOT / "packets").glob("**/facts.json"):
        if OUT in f.parents:
            continue
        d = json.loads(f.read_text(encoding="utf-8"))
        for p in d["parties"]:
            words.update(w for w in p["name"].replace(".", "").split() if w[:1].isupper() and len(w) > 2)
        places.update(p.get("place") for p in d["parcels"])
        dates.update(x.get("date") for x in d["deeds"] + d.get("deaths", []))
    return words, places, dates - {None}


def main() -> None:
    words, places, dates = _used_elsewhere()
    built, answers, clashes = {}, {}, []
    for slug, (fn, rules, verdict, kind, what) in CASES.items():
        c = fn()
        f = c.facts
        for p in f["parties"]:
            clashes += [f"{slug}: name '{w}'" for w in p["name"].replace(".", "").split()
                        if w in words and w not in ("Savings", "Society", "Credit", "Union", "Valley")]
        clashes += [f"{slug}: place '{p['place']}'" for p in f["parcels"] if p["place"] in places]
        clashes += [f"{slug}: date {x['date']}" for x in f["deeds"] + f.get("deaths", []) if x["date"] in dates]
        built[slug] = c
        answers[slug] = {"region": c.region, "kind": kind, "expected_verdict": verdict,
                         "expected_rules": rules, "what": what}
    if clashes:
        sys.exit("reused from another packet:\n  " + "\n  ".join(clashes))
    for slug, c in built.items():
        c.write(OUT / slug)
    (OUT / "answers.json").write_text(json.dumps(answers, indent=2) + "\n", encoding="utf-8")
    kinds = [a["kind"] for a in answers.values()]
    print(f"wrote {len(built)} cases ({kinds.count('problem')} problem, {kinds.count('clean')} clean, "
          f"{kinds.count('tricky')} tricky) and answers.json")


if __name__ == "__main__":
    main()
