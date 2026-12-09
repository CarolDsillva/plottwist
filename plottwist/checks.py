"""Run every check against a packet's Relate file and build the verdict."""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import relate

from . import matching
from .loader import load
from .regions import pack

RULES_DIR = Path(__file__).parent / "rules"
CHAIN_QUERY = Path(__file__).parent / "queries" / "chain.cypher"
GRAPH_QUERY = Path(__file__).parent / "queries" / "graph.cypher"
RULES_VERSION = "0.1.0"
SEVERITY_ORDER = {"high": 0, "medium": 1, "cant_check": 2}
SEVERITY_LABEL = {"high": "HIGH", "medium": "MEDIUM", "cant_check": "CAN'T CHECK"}


def run_checks(db) -> list[dict]:
    # Suggest possible same-person pairs first (MAYBE_SAME edges); R1 and R6 read them.
    region = pack(list(db.execute("MATCH (p:Packet) RETURN p.region AS r"))[0]["r"])
    matching.write(db, matching.suggest(db, region))
    flags: list[dict] = []
    for path in sorted(RULES_DIR.glob("*.cypher")):
        try:
            flags.extend(dict(r) for r in db.execute(path.read_text()))
        except Exception as exc:  # one broken check must not hide the others
            flags.append({"rule": path.stem.split("_")[0], "severity": "cant_check",
                          "summary": f"Check {path.stem} failed to run: {exc}",
                          "steps": [], "pages": [], "deeds": [], "nodes": [], "missing": [],
                          "question": ""})
    for f in flags:
        f["pages"] = list(dict.fromkeys(f["pages"]))
        f["deeds"] = list(dict.fromkeys(f["deeds"]))
        f["nodes"] = list(dict.fromkeys(f["nodes"]))
    flags.sort(key=lambda f: (SEVERITY_ORDER.get(f["severity"], 9), f["rule"]))
    return flags


def verdict(flags: list[dict]) -> str:
    if any(f["severity"] == "high" for f in flags):
        return "STOP"
    if any(f["severity"] == "medium" for f in flags):
        return "ASK YOUR LAWYER"
    if any(f["severity"] == "cant_check" for f in flags):
        return "INCOMPLETE"
    return "NO PROBLEMS FOUND"


def check(target: str | Path, store: str | Path | None = None) -> dict:
    """Check a packet folder (rebuilds its packet.rl) or an existing .rl file.

    `store` puts the rebuilt graph somewhere else, leaving the packet folder untouched.

    Returns everything the CLI and the HTML report need: packet info, verdict,
    findings, and the source pages (full text when the packet folder is at hand).
    """
    target = Path(target)
    packet_dir = target if target.is_dir() else None
    db = load(target, store) if packet_dir else relate.connect(str(target))
    with db:
        return _check_open(db, packet_dir)


def _check_open(db, packet_dir: Path | None) -> dict:
    packet = dict(list(db.execute(
        "MATCH (p:Packet) RETURN p.name AS name, p.fictional AS fictional, p.rule_pack AS rule_pack, "
        "p.region AS region"))[0])
    region = pack(packet["region"])
    packet["region_name"] = region["name"]
    packet["deed_types"] = region["deed_types"]   # local names for the document types (display only)
    flags = run_checks(db)
    result = verdict(flags)
    save_run(db, flags, result)

    pages = {}
    for r in db.execute("MATCH (s:SourcePage) RETURN s.id AS id, s.file AS file, s.excerpt AS excerpt ORDER BY s.id"):
        page = dict(r)
        path = packet_dir / page["file"] if packet_dir else None
        page["text"] = path.read_text(encoding="utf-8") if path and path.is_file() else None
        pages[page["id"]] = page
    return {**packet, "verdict": result, "flags": flags, "pages": pages,
            "chain": chain(db), "graph": graph(db), "rules_version": RULES_VERSION}


def chain(db) -> list[dict]:
    """The documents in date order, for drawing the chain (decides nothing)."""
    return [dict(r) for r in db.execute(CHAIN_QUERY.read_text(encoding="utf-8"))]


def graph(db) -> list[dict]:
    """Every node and relationship, for drawing the graph (decides nothing)."""
    return [dict(r) for r in db.execute(GRAPH_QUERY.read_text(encoding="utf-8"))]


def save_run(db, flags: list[dict], result: str) -> None:
    """Record this run inside the .rl file so anyone can inspect it later."""
    db.execute("MATCH (r:Run) DETACH DELETE r")
    db.execute("MATCH (f:Flag) DETACH DELETE f")
    db.execute(
        "CREATE (:Run {at:$at, rules_version:$v, verdict:$verdict, flag_count:$n})",
        {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "v": RULES_VERSION,
         "verdict": result, "n": len(flags)},
    )
    for i, f in enumerate(flags):
        db.execute(
            """MATCH (r:Run)
               CREATE (r)-[:RAISED]->(fl:Flag {n:$n, rule:$rule, severity:$sev, summary:$summary,
                                               steps:$steps, question:$q})
               WITH fl UNWIND $pages AS pid
               MATCH (p:SourcePage {id:pid}) CREATE (fl)-[:EVIDENCED_BY]->(p)""",
            {"n": i, "rule": f["rule"], "sev": f["severity"], "summary": f["summary"],
             "steps": " -> ".join(f["steps"]), "q": f.get("question", ""), "pages": f["pages"] or ["__none__"]},
        )
        db.execute(
            """MATCH (:Run)-[:RAISED]->(fl:Flag {n:$n}) UNWIND $deeds AS did
               MATCH (d:Deed {id:did}) CREATE (fl)-[:POINTS_AT]->(d)""",
            {"n": i, "deeds": f["deeds"] or ["__none__"]},
        )
