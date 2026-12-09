"""Run every check against a packet's Relate file and build the verdict."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from pathlib import Path

import relate

from .loader import load

RULES_DIR = Path(__file__).parent / "rules"
CHAIN_QUERY = Path(__file__).parent / "queries" / "chain.cypher"
GRAPH_QUERY = Path(__file__).parent / "queries" / "graph.cypher"
RULES_VERSION = "0.1.0"
SEVERITY_ORDER = {"high": 0, "medium": 1, "cant_check": 2}
SEVERITY_LABEL = {"high": "HIGH", "medium": "MEDIUM", "cant_check": "CAN'T CHECK"}


def _fuzzy_query(text: str) -> str:
    words = re.findall(r"[A-Za-z0-9]+", text)
    return " OR ".join(f"{w}~" for w in words if len(w) > 2) or text


def check_spelling_variants(db) -> list[dict]:
    """R6: names or survey numbers spelled differently that may be the same.

    If both the seller and the land look like variants, say so: it may be the
    same land sold twice.
    """
    flags = []
    party_pairs = {}
    for row in db.execute("MATCH (p:Party) RETURN p.id AS id, p.name AS name"):
        hits = db.execute(
            "MATCH (n:Party) SEARCH n IN (FULLTEXT INDEX party_name FOR $q LIMIT 5) SCORE AS score "
            "WHERE n.id <> $id RETURN n.id AS id, n.name AS name, score",
            {"q": _fuzzy_query(row["name"]), "id": row["id"]},
        )
        for h in hits:
            key = tuple(sorted([row["id"], h["id"]]))
            party_pairs[key] = (row["name"], h["name"])

    parcel_pairs = {}
    for row in db.execute("MATCH (c:Parcel) RETURN c.id AS id, c.label AS label"):
        hits = db.execute(
            "MATCH (n:Parcel) SEARCH n IN (FULLTEXT INDEX parcel_label FOR $q LIMIT 5) SCORE AS score "
            "WHERE n.id <> $id RETURN n.id AS id, n.label AS label, score",
            {"q": _fuzzy_query(row["label"]), "id": row["id"]},
        )
        for h in hits:
            key = tuple(sorted([row["id"], h["id"]]))
            parcel_pairs[key] = (row["label"], h["label"])

    # Where a variant person sold a variant parcel, report it as a possible double sale.
    for (pa, pb), (na, nb) in party_pairs.items():
        for (ca, cb), (la, lb) in parcel_pairs.items():
            rows = list(db.execute(
                """MATCH (x:Party)-[:GRANTOR]->(:Deed)<-[:EXECUTED_UNDER*0..1]-(s1:Deed {type:'Sale'})-[:CONVEYS]->(c1:Parcel)
                   MATCH (y:Party)-[:GRANTOR]->(:Deed)<-[:EXECUTED_UNDER*0..1]-(s2:Deed {type:'Sale'})-[:CONVEYS]->(c2:Parcel)
                   WHERE x.id IN $ps AND y.id IN $ps AND x <> y AND c1.id IN $cs AND c2.id IN $cs AND c1 <> c2
                   OPTIONAL MATCH (s1)-[:CITED_IN]->(p1:SourcePage)
                   OPTIONAL MATCH (s2)-[:CITED_IN]->(p2:SourcePage)
                   MATCH (s1)-[:GRANTEE]->(b1:Party)
                   MATCH (s2)-[:GRANTEE]->(b2:Party)
                   RETURN x.name AS x, y.name AS y, c1.label AS c1, c2.label AS c2,
                          toString(s1.date) AS d1, toString(s2.date) AS d2,
                          b1.name AS b1, b2.name AS b2, p1.id AS p1, p2.id AS p2,
                          s1.id AS s1, s2.id AS s2, x.id AS xid, y.id AS yid,
                          c1.id AS c1id, c2.id AS c2id, b1.id AS b1id, b2.id AS b2id
                   ORDER BY d1 LIMIT 1""",
                {"ps": [pa, pb], "cs": [ca, cb]},
            ))
            if rows:
                r = rows[0]
                flags.append({
                    "rule": "R6", "severity": "high",
                    "summary": (f"'{r['x']}' and '{r['y']}' may be the same person, and '{r['c1']}' and "
                                f"'{r['c2']}' may be the same land. If so, it was sold twice: to {r['b1']} "
                                f"on {r['d1']} and to {r['b2']} on {r['d2']}."),
                    "steps": [f"{r['x']} sold {r['c1']} to {r['b1']} ({r['d1']})",
                              f"Similar spelling: {r['y']} / {r['c2']}",
                              f"{r['y']} side sold {r['c2']} to {r['b2']} ({r['d2']})"],
                    "pages": [p for p in (r["p1"], r["p2"]) if p],
                    "deeds": [r["s1"], r["s2"]],
                    "nodes": [r["xid"], r["s1"], r["b1id"], r["c1id"], r["yid"], r["s2"], r["b2id"], r["c2id"]],
                    "missing": [{"from": r["xid"], "to": r["yid"], "label": "same person?"},
                                {"from": r["c1id"], "to": r["c2id"], "label": "same land?"}],
                    "question": "Ask whether these are the same person and the same survey number, and who holds each sale deed.",
                })
                return flags

    for (pa, pb), (na, nb) in party_pairs.items():
        flags.append({"rule": "R6", "severity": "medium",
                      "summary": f"'{na}' and '{nb}' are spelled similarly and may be the same person.",
                      "steps": [na, nb], "pages": [], "deeds": [], "nodes": [pa, pb],
                      "missing": [{"from": pa, "to": pb, "label": "same person?"}],
                      "question": "Ask whether these names refer to the same person."})
    return flags


def run_checks(db) -> list[dict]:
    flags: list[dict] = []
    for path in sorted(RULES_DIR.glob("*.cypher")):
        try:
            flags.extend(dict(r) for r in db.execute(path.read_text()))
        except Exception as exc:  # one broken check must not hide the others
            flags.append({"rule": path.stem.split("_")[0], "severity": "cant_check",
                          "summary": f"Check {path.stem} failed to run: {exc}",
                          "steps": [], "pages": [], "deeds": [], "nodes": [], "missing": [],
                          "question": ""})
    flags.extend(check_spelling_variants(db))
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
        "MATCH (p:Packet) RETURN p.name AS name, p.fictional AS fictional, p.rule_pack AS rule_pack"))[0])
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
