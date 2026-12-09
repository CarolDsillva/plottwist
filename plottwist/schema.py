"""The shape of a deed packet. All sample packets are fictional.

Field and document-type names are neutral (owner, parcel_id, POA, Lien, heir). Local words
(survey number, GPA, deed of trust, ...) live in the region packs under regions/.
"""
from __future__ import annotations

import datetime as dt
from typing import Literal, Optional

from pydantic import BaseModel, Field

DeedType = Literal["Sale", "Gift", "Partition", "Release", "Inheritance",
                   "POA", "Revocation", "Lien", "LienRelease"]


class Page(BaseModel):
    id: str
    file: str
    excerpt: str = Field(description="Short line from the page that the fact comes from")


class Parcel(BaseModel):
    id: str
    parcel_id: str = Field(description="The number people use for it (survey no., APN, title no.)")
    place: str
    area: Optional[int | float] = Field(None, description="In the region pack's area_unit")
    parent: Optional[str] = None
    page: Optional[str] = None


class Party(BaseModel):
    id: str
    name: str
    # Extra identity clues the region pack names, e.g. {"relation": "s/o", "relative": "Ramaiah"}
    # (in), {"middle": "J", "suffix": "Jr"} (us), {"surnames": "Wanjiru Kamau"} (ke).
    clues: dict[str, str] = {}


class Deed(BaseModel):
    id: str
    type: DeedType
    doc_no: Optional[str] = None
    date: Optional[dt.date] = None
    grantors: list[str] = []
    grantees: list[str] = []
    parcel: Optional[str] = None
    area: Optional[int | float] = None
    under_poa: Optional[str] = Field(None, description="Id of the POA deed this was signed under")
    revokes: Optional[str] = None
    releases: Optional[str] = Field(None, description="Id of the Lien this LienRelease ends")
    page: str


class Death(BaseModel):
    party: str
    date: Optional[dt.date] = None
    page: str


class Heir(BaseModel):
    heir: str
    of: str
    page: str


class ProposedSale(BaseModel):
    seller: str
    parcel: str
    page: Optional[str] = None


class Identity(BaseModel):
    """The user's answer to "are these the same person?" (stored as SAME_AS / NOT_SAME)."""
    a: str
    b: str
    same: bool
    note: Optional[str] = None


class Packet(BaseModel):
    name: str
    fictional: bool = True
    region: str = "in"
    proposed_sale: ProposedSale
    pages: list[Page]
    parcels: list[Parcel]
    parties: list[Party]
    deeds: list[Deed]
    deaths: list[Death] = []
    heirs: list[Heir] = []
    identity: list[Identity] = []

    def check_references(self) -> list[str]:
        """Return a list of broken ids so bad packets fail loudly."""
        problems: list[str] = []
        page_ids = {p.id for p in self.pages}
        party_ids = {p.id for p in self.parties}
        parcel_ids = {p.id for p in self.parcels}
        deed_ids = {d.id for d in self.deeds}
        for d in self.deeds:
            if d.page not in page_ids:
                problems.append(f"deed {d.id}: unknown page {d.page}")
            for pid in d.grantors + d.grantees:
                if pid not in party_ids:
                    problems.append(f"deed {d.id}: unknown party {pid}")
            if d.parcel and d.parcel not in parcel_ids:
                problems.append(f"deed {d.id}: unknown parcel {d.parcel}")
            for ref in (d.under_poa, d.revokes, d.releases):
                if ref and ref not in deed_ids:
                    problems.append(f"deed {d.id}: unknown deed {ref}")
        for x in self.deaths:
            if x.party not in party_ids:
                problems.append(f"death: unknown party {x.party}")
        for h in self.heirs:
            if h.heir not in party_ids or h.of not in party_ids:
                problems.append(f"heir {h.heir} of {h.of}: unknown party")
        for i in self.identity:
            if i.a not in party_ids or i.b not in party_ids or i.a == i.b:
                problems.append(f"identity {i.a} / {i.b}: unknown or same party")
        if self.proposed_sale.seller not in party_ids:
            problems.append("proposed_sale: unknown seller")
        if self.proposed_sale.parcel not in parcel_ids:
            problems.append("proposed_sale: unknown parcel")
        if self.proposed_sale.page and self.proposed_sale.page not in page_ids:
            problems.append(f"proposed_sale: unknown page {self.proposed_sale.page}")
        return problems
