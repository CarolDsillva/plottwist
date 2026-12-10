"""MCP server: lets an AI assistant (Claude Desktop, Claude Code, ...) ask Plot Twist
about a packet. Start it with `plottwist mcp`.

The assistant can run the fixed checks and read the graph, but it cannot change the
verdict: the verdict comes only from the Cypher rules, and graph queries run on a
read-only connection (Relate itself refuses writes). Every call builds the packet's
graph in a temporary folder, so nothing in the packets folder is ever changed.

The draft tools (start_draft, propose_facts, show_draft) let the assistant read a document
the user gives it and *propose* facts. They write only to the drafts folder (drafts/ by
default), never to packets/. Proposed facts are not checked and never reach the verdict
until a person accepts each one in the browser (see plottwist/drafts.py).
"""
from __future__ import annotations

import json
import tempfile
from pathlib import Path

import relate
from mcp.server.fastmcp import FastMCP

from . import drafts
from .checks import check
from .loader import load, read_packet

DEFAULT_PACKETS = Path(__file__).resolve().parents[1] / "packets"
NOTE = ("Fictional sample data. Not legal advice: Plot Twist only checks the papers in the "
        "packet, with fixed rules. A property lawyer should review any land purchase.")
MAX_ROWS = 200
QUERY_SECONDS = 10

mcp = FastMCP("plot-twist")
_packets_root = DEFAULT_PACKETS
_drafts_root = drafts.DEFAULT_DRAFTS


def _packet_dir(packet: str) -> Path:
    """Only the packet folders that exist are allowed (no paths, no '..')."""
    names = {p.name: p for p in _packets_root.iterdir() if (p / "facts.json").is_file()}
    if packet not in names:
        raise ValueError(f"Unknown packet {packet!r}. Known packets: {', '.join(sorted(names))}")
    return names[packet]


def _plain(value):
    """Make Relate values (dates, nodes, relationships, paths) safe to send as JSON."""
    def convert(v):
        return v.to_dict() if hasattr(v, "to_dict") else str(v)  # nodes etc. / dates
    return json.loads(json.dumps(value, default=convert))


@mcp.tool()
def list_packets() -> list[dict]:
    """List the property document packets Plot Twist can check."""
    out = []
    for d in sorted(p for p in _packets_root.iterdir() if (p / "facts.json").is_file()):
        packet = read_packet(d)
        out.append({"packet": d.name, "title": packet.name, "fictional": packet.fictional,
                    "pages": len(packet.pages), "deeds": len(packet.deeds)})
    return out


@mcp.tool()
def check_packet(packet: str) -> dict:
    """Run every Plot Twist check on a packet and return the verdict and findings.

    Verdicts: STOP, ASK YOUR LAWYER, INCOMPLETE, or NO PROBLEMS FOUND. Each finding
    has a rule id, a plain summary, the chain of steps, the source page ids it
    came from, and a question to ask the seller. Report these as given; do not
    soften, upgrade or add to the verdict.
    """
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        result = check(_packet_dir(packet), store=Path(tmp) / "packet.rl")
    return {"packet": packet, "title": result["name"], "verdict": result["verdict"],
            "flags": result["flags"], "rules_version": result["rules_version"], "note": NOTE}


@mcp.tool()
def read_page(packet: str, page_id: str) -> dict:
    """Read the full text of one source page (for example 'p05') from a packet,
    so a finding can be checked against the document it came from."""
    d = _packet_dir(packet)
    pages = {p.id: p for p in read_packet(d).pages}
    if page_id not in pages:
        raise ValueError(f"Unknown page {page_id!r}. Pages: {', '.join(pages)}")
    path = (d / pages[page_id].file).resolve()
    if d.resolve() not in path.parents or not path.is_file():
        raise ValueError(f"Page file for {page_id!r} is missing")
    return {"packet": packet, "id": page_id, "file": pages[page_id].file,
            "text": path.read_text(encoding="utf-8")}


@mcp.tool()
def query_graph(packet: str, cypher: str) -> dict:
    """Run a READ-ONLY Cypher query on a packet's Relate graph (writes are refused).

    Graph model:
      (:Party {id,name,...name clues})-[:GRANTOR]->(:Deed {id,type,date,doc_no,area})-[:GRANTEE]->(:Party)
      (:Deed)-[:CONVEYS]->(:Parcel {id,label,parcel_id,place,area,unit})
      (:Deed)-[:EXECUTED_UNDER]->(:Deed {type:'POA'})   (:Deed)-[:REVOKES|RELEASES]->(:Deed)
      (:Party)-[:SAME_AS|NOT_SAME]->(:Party)   (the user's answers about who is who)
      (:Party)-[:DIED_ON]->(:Event {type:'Death',date})  (:Party)-[:HEIR_OF]->(:Party)
      (:Parcel)-[:SUBDIVIDED_INTO]->(:Parcel)  (:Offer {note})-[:SELLER]->(:Party), (:Offer)-[:OF]->(:Parcel)
      every fact -[:CITED_IN]->(:SourcePage {id,file,excerpt})
    Deed types: Sale, Gift, Partition, Release, Inheritance, POA, Revocation, Lien, LienRelease.
    At most 200 rows; 10 second limit.
    """
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        store = Path(tmp) / "packet.rl"
        load(_packet_dir(packet), store).close()
        with relate.connect(str(store), read_only=True) as db:
            db.statement_timeout = QUERY_SECONDS
            rows = []
            for r in db.execute(cypher):
                if len(rows) == MAX_ROWS:
                    return {"rows": _plain(rows), "truncated": True, "note": NOTE}
                rows.append(dict(r))
    return {"rows": _plain(rows), "truncated": False, "note": NOTE}


@mcp.tool()
def start_draft(title: str, region: str) -> dict:
    """Start a draft case for documents the user wants to check (region: in, us or ke).

    Use this when the user gives you their own property documents (a PDF, a photo, pasted
    text). Then call propose_facts once per document. You only PROPOSE facts: the user accepts
    or rejects each one in the Plot Twist web app before any check runs on it. Never tell the
    user the land is fine; the checks have not run on proposed facts.

    Returns the draft id and what this region calls things (parcel label, area unit, the
    name clues to record for each person, e.g. relation "s/o" and relative "Ramaiah" in India).
    """
    return {**drafts.start(_drafts_root, title, region), "next": (
        "Call propose_facts once per document. When done, tell the user to open Plot Twist, "
        "My investigations, Import, choose the draft file, and confirm each proposed fact.")}


@mcp.tool()
def propose_facts(draft: str, document_name: str, document_text: str, excerpt: str, facts: dict) -> dict:
    """Propose the facts one document states, for the user to confirm. All or nothing.

    document_text: the document's full text as you read it (it is shown next to each fact).
    excerpt: one line copied word for word from document_text, the line the facts come from.
    facts: any of these lists (ids are short lowercase words you choose, e.g. "ramaiah", "d1994"):
      parties: [{id, name, clues: {<region name clue>: value}}]
      parcels: [{id, parcel_id, place, area (number, region's unit, optional), parent (id of the
                 parcel it was split from, optional)}]
      deeds:   [{id, type, doc_no, date (YYYY-MM-DD), grantors: [party ids], grantees: [party ids],
                 parcel (parcel id), area (if only part of the parcel), under_poa (POA deed id),
                 revokes (deed id), releases (Lien deed id)}]
               type is one of Sale, Gift, Partition, Release, Inheritance, POA, Revocation, Lien, LienRelease
      deaths:  [{party, date}]          heirs: [{heir, of}]
      proposed_sale: {seller, parcel}   (only for the sale the user is about to pay for)
    The page is filled in for you. Reuse a person's or parcel's id when a later document names
    them again. Leave out anything the document does not say; never guess a date or a name.
    Do not decide whether two names are the same person: the user answers that.
    """
    return drafts.propose(_drafts_root, draft, document_name, document_text, excerpt, facts)


@mcp.tool()
def show_draft(draft: str) -> dict:
    """Show the facts proposed so far in a draft (none of them is confirmed or checked yet)."""
    return drafts.show(_drafts_root, draft)


def serve(packets: str | Path | None = None, drafts_dir: str | Path | None = None) -> None:
    """Run the server over stdio (what Claude Desktop and Claude Code expect)."""
    global _packets_root, _drafts_root
    if packets:
        _packets_root = Path(packets).resolve()
    if drafts_dir:
        _drafts_root = Path(drafts_dir).resolve()
    mcp.run()
