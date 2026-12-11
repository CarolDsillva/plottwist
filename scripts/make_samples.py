"""Write the eight small fictional sample cases into packets/.

    python scripts/make_samples.py

Each case plants exactly one problem (or none). All people, places and numbers are invented.
"""
from __future__ import annotations

from pathlib import Path

from casekit import ROOT, Case, write_index

PACKETS = ROOT / "packets"

# Fictional places, one per region.
US_PLACE = "Pine Hollow County"
IN_PLACE = "Doddahalli"
KE_PLACE = "Mwiti Ridge"


def us_impersonated_seller() -> Case:
    c = Case("Vacant lot, Pine Hollow County: the seller died years ago (fictional)", "us")
    c.person("ortiz", "Lillian M. Ortiz", middle="M")
    c.person("ames", "Harold W. Ames", middle="W")
    c.parcel("lot17", "104-221-017", US_PLACE, 21780, note="Vacant land, no structures.")
    c.deed("d1987", "Sale", "1987-04-22", ["ortiz"], ["ames"], "lot17", doc_no="1987-004412")
    c.death("ames", "2021-08-14")
    c.offer("ames", "lot17",
            note="Listing signed 'Harold W. Ames'. Seller asks for a quick cash closing by email; "
                 "will not meet in person.")
    return c


def us_poa_after_death() -> Case:
    c = Case("House lot, Pine Hollow County: power of attorney used after death (fictional)", "us")
    c.person("hale", "Robert T. Hale", middle="T")
    c.person("ellis", "Margaret A. Ellis", middle="A")
    c.person("kevin", "Kevin J. Ellis", middle="J")
    c.person("cho", "Brian Cho")
    c.parcel("lot31", "104-318-031", US_PLACE, 9600)
    c.deed("d1999", "Sale", "1999-06-10", ["hale"], ["ellis"], "lot31", doc_no="1999-021877")
    c.deed("poa", "POA", "2015-03-02", ["ellis"], ["kevin"], doc_no="2015-008120")
    c.death("ellis", "2019-11-30")
    c.deed("d2022", "Sale", "2022-02-18", ["ellis"], ["cho"], "lot31", doc_no="2022-004590",
           under_poa="poa")
    c.offer("cho", "lot31")
    return c


def us_clean() -> Case:
    c = Case("Corner lot, Pine Hollow County: nothing wrong (fictional)", "us")
    c.person("diaz", "Elena R. Diaz", middle="R")
    c.person("park", "Samuel Park Jr.", suffix="Jr")
    c.person("bank", "Pine Hollow Savings (fictional)")
    c.person("nguyen", "Thao Nguyen")
    c.parcel("lot5", "104-102-005", US_PLACE, 7200)
    c.deed("d2004", "Sale", "2004-09-01", ["diaz"], ["park"], "lot5", doc_no="2004-033311")
    c.deed("loan", "Lien", "2004-09-01", ["park"], ["bank"], "lot5", doc_no="2004-033312")
    c.deed("paid", "LienRelease", "2019-05-20", ["bank"], ["park"], "lot5", doc_no="2019-012004",
           releases="loan")
    c.deed("d2020", "Sale", "2020-07-15", ["park"], ["nguyen"], "lot5", doc_no="2020-018765")
    c.offer("nguyen", "lot5")
    return c


def us_heir_and_split() -> Case:
    """The first sample: both of Plot Twist's distinctive checks fire on the plot being offered.
    The mother sold three lots carved from her tract that add up to more land than it has (R4).
    After she died, her son sold "what was left" of it without his sister signing (R7)."""
    c = Case("Tract 405, Pine Hollow County: an heir never signed, and more land sold than exists (fictional)", "us")
    c.person("whitaker", "Edwin J. Whitaker", middle="J")
    c.person("ruth", "Ruth A. Calloway", middle="A")
    c.person("dean", "Dean R. Calloway", middle="R")
    c.person("nora", "Nora L. Calloway", middle="L")
    c.person("baxter", "Owen P. Baxter", middle="P")
    c.person("lin", "Grace Lin")
    c.person("moreno", "Luis E. Moreno", middle="E")
    c.person("frost", "Janet K. Frost", middle="K")
    c.parcel("t405", "104-405-000", US_PLACE, 87120)
    c.parcel("t405_1", "104-405-001", US_PLACE, 43560, parent="t405")
    c.parcel("t405_2", "104-405-002", US_PLACE, 30000, parent="t405")
    c.parcel("t405_3", "104-405-003", US_PLACE, 30000, parent="t405")
    c.deed("d1996", "Sale", "1996-05-03", ["whitaker"], ["ruth"], "t405", doc_no="1996-011208", area=87120)
    c.deed("d2004", "Sale", "2004-03-19", ["ruth"], ["baxter"], "t405_1", doc_no="2004-006631", area=43560)
    c.deed("d2008", "Sale", "2008-08-07", ["ruth"], ["lin"], "t405_2", doc_no="2008-019954", area=30000)
    c.deed("d2011", "Sale", "2011-10-24", ["ruth"], ["moreno"], "t405_3", doc_no="2011-025310", area=30000)
    c.death("ruth", "2016-01-12")
    c.heirs("ruth", ["dean", "nora"])
    c.deed("d2020", "Sale", "2020-04-30", ["dean"], ["frost"], "t405", doc_no="2020-009877")
    c.offer("frost", "t405")
    return c


def in_heir_missing() -> Case:
    c = Case("Survey 47/2, Doddahalli: a legal heir never signed (fictional)", "in")
    c.person("kalappa", "Kalappa", relation="s/o", relative="Doddaiah")
    c.person("ramaiah", "Ramaiah", relation="s/o", relative="Kalappa")
    c.person("suresh", "Suresh", relation="s/o", relative="Ramaiah")
    c.person("kavya", "Kavya", relation="d/o", relative="Ramaiah")
    c.person("prakash", "Prakash", relation="s/o", relative="Nagaraj")
    c.parcel("s47", "47/2", IN_PLACE, 10890)
    c.deed("d1994", "Partition", "1994-05-01", ["kalappa"], ["ramaiah"], "s47")
    c.death("ramaiah", "2016-02-02")
    c.heirs("ramaiah", ["suresh", "kavya"])
    c.deed("d2019", "Sale", "2019-03-11", ["suresh"], ["prakash"], "s47")
    c.offer("prakash", "s47")
    return c


def in_heir_and_split() -> Case:
    """The first sample: both of Plot Twist's distinctive checks fire on the plot being offered.
    The father sold three parts of his plot that add up to more land than it has (R4). After he
    died, his son sold "what was left" of it without his sister signing (R7)."""
    c = Case("Survey 63, Doddahalli: an heir never signed, and more land sold than exists (fictional)", "in")
    c.person("thimmaiah", "Thimmaiah", relation="s/o", relative="Hanumaiah")
    c.person("basavaraj", "Basavaraj", relation="s/o", relative="Thimmaiah")
    c.person("manjunath", "Manjunath", relation="s/o", relative="Basavaraj")
    c.person("leela", "Leela", relation="d/o", relative="Basavaraj")
    c.person("venkatesh", "Venkatesh", relation="s/o", relative="Govindappa")
    c.person("shobha", "Shobha", relation="w/o", relative="Sridhar")
    c.person("girija", "Girija", relation="d/o", relative="Ramesh")
    c.person("pavithra", "Pavithra", relation="w/o", relative="Naveen")
    c.parcel("s63", "63", IN_PLACE, 9000)
    c.parcel("s63_1", "63/1", IN_PLACE, 4500, parent="s63")
    c.parcel("s63_2", "63/2", IN_PLACE, 3000, parent="s63")
    c.parcel("s63_3", "63/3", IN_PLACE, 3000, parent="s63")
    c.deed("d1998", "Partition", "1998-07-14", ["thimmaiah"], ["basavaraj"], "s63", area=9000)
    c.deed("d2005", "Sale", "2005-02-09", ["basavaraj"], ["venkatesh"], "s63_1", area=4500)
    c.deed("d2009", "Sale", "2009-01-18", ["basavaraj"], ["shobha"], "s63_2", area=3000)
    c.deed("d2012", "Sale", "2012-11-05", ["basavaraj"], ["girija"], "s63_3", area=3000)
    c.death("basavaraj", "2015-09-23")
    c.heirs("basavaraj", ["manjunath", "leela"])
    c.deed("d2019", "Sale", "2019-06-27", ["manjunath"], ["pavithra"], "s63")
    c.offer("pavithra", "s63")
    return c


def in_oversold_split() -> Case:
    c = Case("Survey 88, Doddahalli: more land sold than exists (fictional)", "in")
    c.person("siddappa", "Siddappa", relation="s/o", relative="Ningappa")
    c.person("girish", "Girish", relation="s/o", relative="Siddappa")
    c.person("asha", "Asha", relation="w/o", relative="Mahesh")
    c.person("bhaskar", "Bhaskar", relation="s/o", relative="Rangappa")
    c.person("chandra", "Chandra", relation="d/o", relative="Lokesh")
    c.parcel("s88", "88", IN_PLACE, 12000)
    c.parcel("s88_1", "88/1", IN_PLACE, 6000, parent="s88")
    c.parcel("s88_2", "88/2", IN_PLACE, 6000, parent="s88")
    c.parcel("s88_3", "88/3", IN_PLACE, 4000, parent="s88")
    c.deed("d2001", "Partition", "2001-08-20", ["siddappa"], ["girish"], "s88", area=12000)
    c.deed("d2010", "Sale", "2010-01-12", ["girish"], ["asha"], "s88_1", area=6000)
    c.deed("d2012", "Sale", "2012-06-30", ["girish"], ["bhaskar"], "s88_2", area=6000)
    c.deed("d2015", "Sale", "2015-10-05", ["girish"], ["chandra"], "s88_3", area=4000)
    c.offer("chandra", "s88_3")
    return c


def ke_double_sale() -> Case:
    c = Case("Title 1187, Mwiti Ridge: the same owner sold it twice (fictional)", "ke")
    c.person("njeri", "Njeri Wanjiru Kamau", surnames="Wanjiru Kamau")
    c.person("kamau", "Joseph Kamau", surnames="Kamau")
    c.person("otieno", "Peter Otieno Ouma", surnames="Otieno Ouma")
    c.person("mwangi", "Grace Mwangi", surnames="Mwangi")
    c.parcel("t1187", "1187", KE_PLACE, 0.8)
    c.deed("d2005", "Inheritance", "2005-07-19", ["kamau"], ["njeri"], "t1187")
    c.death("kamau", "2004-12-01")
    c.deed("d2012", "Sale", "2012-03-08", ["njeri"], ["otieno"], "t1187")
    c.deed("d2016", "Sale", "2016-09-27", ["njeri"], ["mwangi"], "t1187")
    c.offer("mwangi", "t1187")
    return c


def ke_unpaid_loan() -> Case:
    c = Case("Title 2240, Mwiti Ridge: a loan on the land was never repaid (fictional)", "ke")
    c.person("achieng", "Achieng Akinyi Odhiambo", surnames="Akinyi Odhiambo")
    c.person("chege", "Daniel Chege", surnames="Chege")
    c.person("bank", "Mwiti Ridge Cooperative Bank (fictional)")
    c.person("kiprop", "Kiprop Kibet", surnames="Kibet")
    c.parcel("t2240", "2240", KE_PLACE, 1.2)
    c.deed("d2003", "Sale", "2003-02-14", ["chege"], ["achieng"], "t2240")
    c.deed("charge", "Lien", "2014-05-06", ["achieng"], ["bank"], "t2240")
    c.deed("d2019", "Sale", "2019-11-22", ["achieng"], ["kiprop"], "t2240")
    c.offer("kiprop", "t2240")
    return c


# Folder name -> builder. The first one is the default screen in the browser app.
CASES = {
    "us-heir-and-split": us_heir_and_split,
    "us-impersonated-seller": us_impersonated_seller,
    "us-poa-after-death": us_poa_after_death,
    "us-clean": us_clean,
    "in-heir-and-split": in_heir_and_split,
    "in-heir-missing": in_heir_missing,
    "in-oversold-split": in_oversold_split,
    "ke-double-sale": ke_double_sale,
    "ke-unpaid-loan": ke_unpaid_loan,
}

if __name__ == "__main__":
    for folder, build in CASES.items():
        build().write(PACKETS / folder)
        print("wrote", Path("packets") / folder)
    write_index(PACKETS)
