"""Write the court-based cases into packets/real_cases/.

Each case follows the order of events in a published judgment or press release. Every person,
place, plot number and exact date is changed (only the order of events and the rough gaps between
them are kept), so no real person's name is in the repo. source.md says where the case comes from.

    python scripts/make_real_cases.py
"""
from __future__ import annotations

import json
from pathlib import Path

from casekit import ROOT, Case

OUT = ROOT / "packets" / "real_cases"
BANNER = ("**Based on a published case. Names and details changed.** Every person, place, plot "
          "number and exact date here is invented; only the order of events follows the source.")
IN_PLACE = "Hosalli"            # fictional
US_PLACE = "Cedar Bend County"  # fictional

CASES: list[dict] = []


def case(slug: str, *, source: str, url: str, court: str, year: int, problem: str, expect: list[str],
         story: str, outcome: str, note: str = ""):
    def wrap(build):
        CASES.append({"slug": slug, "source": source, "url": url, "court": court, "year": year,
                      "problem": problem, "expect": expect, "story": story, "outcome": outcome,
                      "note": note, "build": build})
        return build
    return wrap


@case("poa-sale-after-owner-died", source="Indian Kanoon", url="https://indiankanoon.org/doc/396999/",
      court="Rajasthan High Court", year=2007, problem="Power of attorney used after the owner died",
      expect=["R3"],
      story="An owner gave a relative a power of attorney. The owner died a few months later. About "
            "six years after the death, the agent used the power of attorney to sell the land to a "
            "member of his own family.",
      outcome="The court upheld the cancellation of the sale: a power of attorney ends when the owner dies.")
def _():
    c = Case("Survey 12, Hosalli: agent sold six years after the owner died (based on a published case)", "in")
    c.person("own", "Thimmaiah", relation="s/o", relative="Chikkanna")
    c.person("agt", "Basavaraj", relation="s/o", relative="Thimmaiah")
    c.person("prev", "Chikkanna", relation="s/o", relative="Hanumaiah")
    c.person("buy", "Leelavathi", relation="w/o", relative="Basavaraj")
    c.parcel("p", "12", IN_PLACE, 21780)
    c.deed("acq", "Partition", "1981-04-02", ["prev"], ["own"], "p")
    c.deed("poa", "POA", "1996-05-20", ["own"], ["agt"])
    c.death("own", "1996-10-14")
    c.deed("sale", "Sale", "2002-06-03", ["own"], ["buy"], "p", under_poa="poa")
    c.offer("buy", "p")
    return c


@case("poa-sale-after-revocation", source="Indian Kanoon", url="https://indiankanoon.org/doc/60193447/",
      court="Madras High Court", year=2026, problem="Power of attorney used after it was cancelled",
      expect=["R3"],
      story="An owner gave an agent a power of attorney to sell a flat. About seven weeks later the "
            "owner registered a cancellation of it. Two months after that, the agent still sold the flat.",
      outcome="The court upheld this sale because it was not proved that the cancellation reached the "
              "agent or the buyer. The papers still show a sale after a registered cancellation, "
              "which is exactly what a buyer should ask about.")
def _():
    c = Case("Flat 3, Survey 40, Hosalli: agent sold after the power was cancelled (based on a published case)", "in")
    c.person("own", "Prabhavathi", relation="w/o", relative="Gangadhar")
    c.person("prev", "Manjunatha", relation="s/o", relative="Eeranna")
    c.person("agt", "Raghavendra", relation="s/o", relative="Puttaswamy")
    c.person("buy", "Shashikala", relation="d/o", relative="Lingaraju")
    c.parcel("p", "40/3", IN_PLACE, 1150)
    c.deed("acq", "Sale", "2004-02-11", ["prev"], ["own"], "p")
    c.deed("poa", "POA", "2007-11-08", ["own"], ["agt"])
    c.deed("rev", "Revocation", "2007-12-27", ["own"], ["agt"], revokes="poa")
    c.deed("sale", "Sale", "2008-02-21", ["own"], ["buy"], "p", under_poa="poa")
    c.offer("buy", "p")
    return c


@case("double-sale-same-year", source="Indian Kanoon", url="https://indiankanoon.org/doc/24941328/",
      court="Jharkhand High Court", year=2025, problem="Same land sold twice",
      expect=["R2"],
      story="An owner registered a sale of a plot to a first buyer. About seven months later the same "
            "owner registered a sale of the same plot to a second buyer.",
      outcome="The court upheld the first registered sale and held the later sale void.")
def _():
    c = Case("Survey 77, Hosalli: the same plot sold twice in one year (based on a published case)", "in")
    c.person("prev", "Doddanna", relation="s/o", relative="Bylappa")
    c.person("own", "Nanjundappa", relation="s/o", relative="Doddanna")
    c.person("b1", "Sumithra", relation="w/o", relative="Ravindra")
    c.person("b2", "Venkatesha", relation="s/o", relative="Muniyappa")
    c.parcel("p", "77", IN_PLACE, 4356)
    c.deed("acq", "Partition", "1988-09-15", ["prev"], ["own"], "p")
    c.deed("s1", "Sale", "1999-03-04", ["own"], ["b1"], "p")
    c.deed("s2", "Sale", "1999-10-12", ["own"], ["b2"], "p")
    c.offer("b2", "p")
    return c


@case("double-sale-decades-later", source="Supreme Court of India",
      url="https://api.sci.gov.in/supremecourt/2022/27766/27766_2022_7_1502_53819_Judgement_19-Jul-2024.pdf",
      court="Supreme Court of India", year=2024, problem="Same land sold twice",
      expect=["R2"],
      story="An owner sold half of a survey number to two brothers. Their deed was stuck at the "
            "registry over stamp duty, so the owner's name stayed in the land records. About 25 years "
            "later the same owner conveyed the same half to someone else.",
      outcome="The Supreme Court restored the first buyers' rights over the later conveyance.",
      note="Plot Twist does not know whether a deed was registered; it only sees that the same owner "
           "signed away the same land twice.")
def _():
    c = Case("Survey 13/1, Hosalli: sold again 25 years later (based on a published case)", "in")
    c.person("own", "Gopalakrishna", relation="s/o", relative="Ramachandra")
    c.person("prev", "Ramachandra", relation="s/o", relative="Krishnappa")
    c.person("b1", "Harish", relation="s/o", relative="Shankarappa")
    c.person("b2", "Dinesh", relation="s/o", relative="Ugrappa")
    c.parcel("p", "13/1", IN_PLACE, 79500)
    c.deed("acq", "Inheritance", "1979-01-08", ["prev"], ["own"], "p")
    c.deed("s1", "Sale", "1984-11-28", ["own"], ["b1"], "p")
    c.deed("s2", "Sale", "2009-11-30", ["own"], ["b2"], "p")
    c.offer("b2", "p")
    return c


@case("heirs-left-out-after-death", source="Supreme Court of India",
      url="https://api.sci.gov.in/supremecourt/2007/30122/30122_2007_17_1501_60158_Judgement_17-Mar-2025.pdf",
      court="Supreme Court of India", year=2025, problem="Legal heirs never signed",
      expect=["R7"],
      story="An owner died leaving a widow, a son and four daughters. Within two years the son sold "
            "part of the property, relying on a release said to be signed by his sisters, which one "
            "sister said she never knowingly signed.",
      outcome="The Supreme Court held the sale valid only for the son's own share.",
      note="This packet holds the papers a buyer would be shown without the disputed release, so the "
           "heirs' signatures are missing.")
def _():
    c = Case("CTS 104, Hosalli: a son sold before his sisters signed (based on a published case)", "in")
    c.person("own", "Kempaiah", relation="s/o", relative="Siddaiah")
    c.person("prev", "Siddaiah", relation="s/o", relative="Bettaiah")
    c.person("wid", "Jayamma", relation="w/o", relative="Kempaiah")
    c.person("son", "Mahadeva", relation="s/o", relative="Kempaiah")
    for i, n in enumerate(["Rathna", "Shobha", "Vimala", "Parvathi"], 1):
        c.person(f"d{i}", n, relation="d/o", relative="Kempaiah")
    c.person("buy", "Narasimha", relation="s/o", relative="Govindaraju")
    c.parcel("p", "104", IN_PLACE, 3586)
    c.deed("acq", "Sale", "1951-06-18", ["prev"], ["own"], "p")
    c.death("own", "1966-04-09")
    c.heirs("own", ["wid", "son", "d1", "d2", "d3", "d4"])
    c.deed("sale", "Sale", "1967-12-02", ["son"], ["buy"], "p")
    c.offer("buy", "p")
    return c


@case("father-sold-while-alive", source="Indian Kanoon", url="https://indiankanoon.org/doc/8872473/",
      court="City Civil Court, Bengaluru", year=2021, problem="Look-alike: heirs say they never signed",
      expect=[],
      story="A father received land in a family partition and, ten years later and while alive, sold "
            "it without his children's consent. Thirty years later the children sued to undo the sale.",
      outcome="The court dismissed the suit: the father's sale bound the family.",
      note="A look-alike: children who never signed, but the owner was alive and sold it himself. "
           "Plot Twist should stay quiet, and does not decide family-necessity questions.")
def _():
    c = Case("Survey 21, Hosalli: the father sold it himself (based on a published case)", "in")
    c.person("gp", "Puttanna", relation="s/o", relative="Kariyappa")
    c.person("own", "Shivalingaiah", relation="s/o", relative="Puttanna")
    c.person("b1", "Lalitha", relation="w/o", relative="Nagendra")
    c.person("b2", "Hosalli Agro Estates (fictional)")
    c.parcel("p", "21", IN_PLACE, 43560)
    c.deed("acq", "Partition", "1969-08-21", ["gp"], ["own"], "p")
    c.deed("s1", "Sale", "1979-03-02", ["own"], ["b1"], "p")
    c.deed("s2", "Sale", "2013-02-26", ["b1"], ["b2"], "p")
    c.offer("b2", "p")
    return c


@case("sold-with-bank-mortgage", source="Indian Kanoon", url="https://indiankanoon.org/doc/177670658/",
      court="District Court, Delhi", year=2011, problem="Sold while a bank loan was unpaid",
      expect=["R5"],
      story="An owner deposited the title deed with a bank as security for a loan. About a year later "
            "the property was sold with a promise that it was free of any charge. The buyers later had "
            "to pay the bank themselves to get the title deed back.",
      outcome="The court ordered the sellers to repay the buyers what they paid the bank, with interest.")
def _():
    c = Case("House 9, Survey 55, Hosalli: sold while the bank held the deed (based on a published case)", "in")
    c.person("prev", "Kalavathi", relation="w/o", relative="Mallesh")
    c.person("own", "Ashok", relation="s/o", relative="Kalavathi")
    c.person("bank", "Hosalli Urban Co-operative Bank (fictional)")
    c.person("buy", "Rekha", relation="w/o", relative="Sudhakar")
    c.parcel("p", "55/9", IN_PLACE, 900)
    c.deed("acq", "Gift", "1997-08-30", ["prev"], ["own"], "p")
    c.deed("loan", "Lien", "2002-02-19", ["own"], ["bank"], "p")
    c.deed("sale", "Sale", "2003-04-16", ["own"], ["buy"], "p")
    c.offer("buy", "p")
    return c


@case("remaining-portion-oversold", source="Indian Kanoon", url="https://indiankanoon.org/doc/1209790/",
      court="Madras High Court", year=1962, problem="More land sold than exists",
      expect=["R4"],
      story="An owner sold most of the western half of a survey number (about 10 cents). About 11 "
            "years later he sold the 'remaining portion' as 6.5 cents, when only about 3 cents were left.",
      outcome="The court held the first buyer's title prevails; the later buyer got no part of the "
              "land the first sale had covered.")
def _():
    c = Case("Survey 90 (west half), Hosalli: the remaining portion was oversold (based on a published case)", "in")
    c.person("prev", "Muniswamy", relation="s/o", relative="Akkayya")
    c.person("own", "Ramanna", relation="s/o", relative="Muniswamy")
    c.person("b1", "Chennappa", relation="s/o", relative="Hanumanthappa")
    c.person("b2", "Sarojamma", relation="w/o", relative="Krishnamurthy")
    c.parcel("p", "90", IN_PLACE, 5663)                    # 13 cents
    c.parcel("p1", "90/1", IN_PLACE, 4356, parent="p")     # 10 cents
    c.parcel("p2", "90/2", IN_PLACE, 2831, parent="p")     # 6.5 cents
    c.deed("acq", "Partition", "1929-11-04", ["prev"], ["own"], "p", area=5663)
    c.deed("s1", "Sale", "1940-09-17", ["own"], ["b1"], "p1", area=4356)
    c.deed("s2", "Sale", "1951-12-11", ["own"], ["b2"], "p2", area=2831)
    c.offer("b2", "p2")
    return c


@case("forged-deed-dead-owner", source="US Department of Justice",
      url="https://www.justice.gov/usao-edva/pr/richmond-fraudster-sentenced-four-years-prison-using-false-documents-take-possession",
      court="US Attorney's Office, Eastern District of Virginia", year=2025,
      problem="Deed in the name of an owner already dead", expect=["R8"],
      story="A schemer targeted vacant properties, some of whose owners had died and were in probate. "
            "He forged the owners' signatures on deeds to himself, had them notarized and recorded "
            "them, then occupied or rented the properties.",
      outcome="He was sentenced to four years in prison for mail fraud.")
def _():
    c = Case("Vacant lot 52, Cedar Bend County: deed signed by an owner already dead (based on a published case)", "us")
    c.person("prev", "Walter E. Brandt", middle="E")
    c.person("own", "Dolores K. Fenwick", middle="K")
    c.person("forger", "Cedar Bend Holdings Trust (fictional)")
    c.person("buy", "Tomas R. Avila", middle="R")
    c.parcel("p", "207-118-052", US_PLACE, 7405, note="Vacant land.")
    c.deed("acq", "Sale", "1993-05-14", ["prev"], ["own"], "p", doc_no="1993-011208")
    c.death("own", "2017-02-03")
    c.deed("forged", "Sale", "2020-09-28", ["own"], ["forger"], "p", doc_no="2020-031577")
    c.offer("forger", "p", note="Seller is a trust; it took the lot by a deed signed in the late owner's name.")
    return c


@case("impersonated-living-owner", source="US Department of Justice",
      url="https://www.justice.gov/usao-sdfl/pr/nigerian-national-sentenced-federal-prison-fraud-scheme",
      court="US Attorney's Office, Southern District of Florida", year=2025,
      problem="Seller impersonation of a living owner", expect=[],
      story="Fraudsters used real owners' personal details to make fake IDs and sale papers for vacant "
            "lots, posed as the owners, and had the buyers' money wired to their own accounts.",
      outcome="One organiser was sentenced to six years in federal prison.",
      note="A known limit: the owner is alive and the paper chain is genuine, so nothing in the papers "
           "is wrong. Only checking the seller's identity (for example a letter to the tax-record "
           "address) catches this. Plot Twist should say NO PROBLEMS FOUND, never 'clear'.")
def _():
    c = Case("Vacant lot 9, Cedar Bend County: someone posing as the living owner (based on a published case)", "us")
    c.person("prev", "Gerald P. Lindqvist", middle="P")
    c.person("own", "Marisol T. Okafor", middle="T")
    c.parcel("p", "207-404-009", US_PLACE, 10890, note="Vacant land.")
    c.deed("acq", "Sale", "2008-07-09", ["prev"], ["own"], "p", doc_no="2008-022641")
    c.offer("own", "p", note="Seller writes only by email and text, asks for a fast cash closing below "
                             "market value, and wants the money wired to a new account.")
    return c


def write_source(meta: dict, out: Path) -> None:
    lines = [f"# Source: {meta['problem']}", "",
             f"- **Source:** [{meta['source']}]({meta['url']})",
             f"- **Court or agency:** {meta['court']}",
             f"- **Year:** {meta['year']}", "",
             "## What happened (our summary)", "", meta["story"], "",
             "## Outcome", "", meta["outcome"], ""]
    if meta["note"]:
        lines += ["## Note", "", meta["note"], ""]
    lines += ["Every name, place, plot number and exact date in this packet is changed. "
              "Only the order of events and the rough gaps between them follow the source.", ""]
    (out / "source.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    index = []
    for meta in CASES:
        built = meta["build"]()
        out = OUT / meta["slug"]
        built.write(out, banner=BANNER)
        write_source(meta, out)
        index.append({k: meta[k] for k in ("slug", "source", "url", "court", "year", "problem", "expect")}
                     | {"name": built.facts["name"], "region": built.region})
    (OUT / "index.json").write_text(json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {len(index)} cases to {OUT}")


if __name__ == "__main__":
    main()
