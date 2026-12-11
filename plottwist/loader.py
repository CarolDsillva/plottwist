"""Turn a packet (facts.json) into a single Relate file (packet.rl)."""
from __future__ import annotations

import json
import os
from pathlib import Path

import relate

from .regions import pack, parcel_label
from .schema import Packet


def _number(text: str) -> int | float:
    f = float(text)
    return int(f) if f.is_integer() else f


def read_packet(packet_dir: str | Path) -> Packet:
    path = Path(packet_dir) / "facts.json"
    # JSON has one number type: read 2.0 as 2, as the browser does, so "2 ha" prints the same in both.
    packet = Packet.model_validate(json.loads(path.read_text(), parse_float=_number))
    problems = packet.check_references()
    if problems:
        raise ValueError("Packet has broken references:\n  " + "\n  ".join(problems))
    return packet


def _iso(d):
    return d.isoformat() if d else None


def load(packet_dir: str | Path, store_path: str | Path | None = None):
    """Build a fresh .rl file from facts.json. Returns the open connection."""
    packet = read_packet(packet_dir)
    store_path = Path(store_path or Path(packet_dir) / "packet.rl")
    if store_path.exists():
        os.remove(store_path)
    db = relate.connect(str(store_path))
    build_graph(db, packet)
    return db


def build_graph(db, packet: Packet) -> None:
    """Write the packet into an empty Relate database. web/engine.js loadFacts() mirrors this."""
    x = db.execute
    region = pack(packet.region)

    x("CREATE (:Packet {name:$name, fictional:$fictional, region:$region, rule_pack:$rule_pack, area_unit:$unit})",
      {"name": packet.name, "fictional": packet.fictional, "region": packet.region,
       "rule_pack": region["rule_pack"], "unit": region["area_unit"]})

    x("UNWIND $rows AS r CREATE (:SourcePage {id:r.id, file:r.file, excerpt:r.excerpt})",
      {"rows": [p.model_dump() for p in packet.pages]})

    x("UNWIND $rows AS r CREATE (p:Party {id:r.id, name:r.name}) SET p += r.clues",
      {"rows": [p.model_dump() for p in packet.parties]})

    x("""UNWIND $rows AS r
         CREATE (:Parcel {id:r.id, parcel_id:r.parcel_id, place:r.place, area:r.area,
                          unit:$unit, label:r.label})""",
      {"unit": region["area_unit"],
       "rows": [{**p.model_dump(), "label": parcel_label(packet.region, p.parcel_id, p.place)}
                for p in packet.parcels]})
    x("""UNWIND $rows AS r
         MATCH (c:Parcel {id:r.id}) MATCH (p:Parcel {id:r.parent})
         CREATE (p)-[:SUBDIVIDED_INTO]->(c)""",
      {"rows": [p.model_dump() for p in packet.parcels if p.parent]})
    x("""UNWIND $rows AS r
         MATCH (c:Parcel {id:r.id}) MATCH (s:SourcePage {id:r.page})
         CREATE (c)-[:CITED_IN]->(s)""",
      {"rows": [p.model_dump() for p in packet.parcels if p.page]})

    deeds = [{**d.model_dump(), "date": _iso(d.date)} for d in packet.deeds]
    x("""UNWIND $rows AS r
         CREATE (d:Deed {id:r.id, type:r.type, doc_no:r.doc_no, date:date(r.date),
                         area:r.area})
         WITH d, r
         MATCH (s:SourcePage {id:r.page})
         CREATE (d)-[:CITED_IN]->(s)""", {"rows": deeds})
    x("""UNWIND $rows AS r UNWIND r.grantors AS g
         MATCH (d:Deed {id:r.id}) MATCH (p:Party {id:g})
         CREATE (p)-[:GRANTOR]->(d)""", {"rows": deeds})
    x("""UNWIND $rows AS r UNWIND r.grantees AS g
         MATCH (d:Deed {id:r.id}) MATCH (p:Party {id:g})
         CREATE (d)-[:GRANTEE]->(p)""", {"rows": deeds})
    x("""UNWIND $rows AS r
         MATCH (d:Deed {id:r.id}) MATCH (c:Parcel {id:r.parcel})
         CREATE (d)-[:CONVEYS {area:r.area}]->(c)""",
      {"rows": [d for d in deeds if d["parcel"]]})
    for field, rel in (("under_poa", "EXECUTED_UNDER"), ("revokes", "REVOKES"), ("releases", "RELEASES")):
        x(f"""UNWIND $rows AS r
              MATCH (d:Deed {{id:r.id}}) MATCH (t:Deed {{id:r.{field}}})
              CREATE (d)-[:{rel}]->(t)""",
          {"rows": [d for d in deeds if d[field]]})

    deaths = [{**d.model_dump(), "date": _iso(d.date)} for d in packet.deaths]
    x("""UNWIND $rows AS r
         MATCH (p:Party {id:r.party}) MATCH (s:SourcePage {id:r.page})
         CREATE (p)-[:DIED_ON]->(e:Event {id:'death:' + r.party, type:'Death', date:date(r.date)})-[:CITED_IN]->(s)""",
      {"rows": deaths})

    x("""UNWIND $rows AS r
         MATCH (h:Party {id:r.heir}) MATCH (o:Party {id:r.of}) MATCH (s:SourcePage {id:r.page})
         CREATE (h)-[:HEIR_OF {page:r.page}]->(o)""",
      {"rows": [h.model_dump() for h in packet.heirs]})

    if packet.proposed_sale:
        x("""MATCH (p:Party {id:$seller}) MATCH (c:Parcel {id:$parcel})
             CREATE (o:Offer {id:'offer', note:'sale being checked'}), (o)-[:SELLER]->(p), (o)-[:OF]->(c)""",
          {"seller": packet.proposed_sale.seller, "parcel": packet.proposed_sale.parcel})
        if packet.proposed_sale.page:
            x("MATCH (o:Offer) MATCH (s:SourcePage {id:$page}) CREATE (o)-[:CITED_IN]->(s)",
              {"page": packet.proposed_sale.page})

    for same, rel in ((True, "SAME_AS"), (False, "NOT_SAME")):
        x(f"""UNWIND $rows AS r
              MATCH (a:Party {{id:r.a}}) MATCH (b:Party {{id:r.b}})
              CREATE (a)-[:{rel} {{note:r.note}}]->(b)""",
          {"rows": [i.model_dump() for i in packet.identity if i.same is same]})

    # Full-text indexes for name and parcel matching (check R6)
    x("CREATE FULLTEXT INDEX party_name IF NOT EXISTS FOR (n:Party) ON EACH [n.name]")
    x("CREATE FULLTEXT INDEX parcel_label IF NOT EXISTS FOR (n:Parcel) ON EACH [n.label]")
