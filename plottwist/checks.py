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
COVERAGE_QUERY = Path(__file__).parent / "queries" / "coverage.cypher"
SCOPE_QUERY = Path(__file__).parent / "queries" / "scope.cypher"
COVERAGE_LABEL = {"supplied": "Supplied", "partial": "Gaps", "not_supplied": "Not supplied",
                  "unverified": "Not verified", "not_needed": "Not needed"}
COVERAGE_GAPS = ("partial", "not_supplied", "unverified")   # worth asking about; never a finding
RULES_VERSION = "1.1.0"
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


def split_scope(db, flags: list[dict]) -> tuple[list[dict], list[dict]]:
    """Split findings into those on the chain of the plot being checked (they decide the verdict)
    and those elsewhere in the records (shown separately, never change the verdict).

    A finding is on the chain if it points at one of the chain's deeds, names one of its parcels,
    or (having no deed of its own, like a missing death date or a same-person question) names
    one of the chain's people. No plot offered: every finding counts."""
    rows = list(db.execute(SCOPE_QUERY.read_text(encoding="utf-8")))
    if not rows:
        return flags, []
    deeds, parcels, people = (set(rows[0][k]) for k in ("deeds", "parcels", "people"))
    def on_chain(f: dict) -> bool:
        nodes = set(f["nodes"])
        return bool(set(f["deeds"]) & deeds or nodes & parcels or (not f["deeds"] and nodes & people))
    return [f for f in flags if on_chain(f)], [f for f in flags if not on_chain(f)]


def check(target: str | Path, store: str | Path | None = None) -> dict:
    """Check a packet folder (rebuilds its packet.rl) or an existing .rl file.

    `store` puts the rebuilt graph somewhere else, leaving the packet folder untouched.

    Returns everything the CLI and the HTML report need: packet info, verdict,
    findings, and the source pages (full text when the packet folder is at hand).
    """
    target = Path(target)
    packet_dir = target if target.is_dir() else None
    if packet_dir:
        # The graph is rebuilt from facts.json, but the record of earlier runs is kept.
        earlier = read_history(Path(store or packet_dir / "packet.rl"))
        db = load(target, store)
        restore_history(db, earlier)
    else:
        db = relate.connect(str(target))
    with db:
        return _check_open(db, packet_dir)


def _check_open(db, packet_dir: Path | None) -> dict:
    packet = dict(list(db.execute(
        "MATCH (p:Packet) RETURN p.name AS name, p.fictional AS fictional, p.rule_pack AS rule_pack, "
        "p.region AS region"))[0])
    region = pack(packet["region"])
    packet["region_name"] = region["name"]
    packet["deed_types"] = region["deed_types"]   # local names for the document types (display only)
    flags, elsewhere = split_scope(db, run_checks(db))
    result = verdict(flags)
    run = save_run(db, flags, result)

    pages = {}
    for r in db.execute("MATCH (s:SourcePage) RETURN s.id AS id, s.file AS file, s.excerpt AS excerpt ORDER BY s.id"):
        page = dict(r)
        path = packet_dir / page["file"] if packet_dir else None
        page["text"] = path.read_text(encoding="utf-8") if path and path.is_file() else None
        pages[page["id"]] = page
    return {**packet, "verdict": result, "flags": flags, "elsewhere": elsewhere, "pages": pages, "run": run,
            "coverage": coverage(db), "chain": chain(db), "graph": graph(db), "rules_version": RULES_VERSION}


def coverage(db) -> list[dict]:
    """What the papers cover and what they leave out (decides nothing, never changes the verdict)."""
    return [dict(r) for r in db.execute(COVERAGE_QUERY.read_text(encoding="utf-8"))]


def chain(db) -> list[dict]:
    """The documents in date order, for drawing the chain (decides nothing)."""
    return [dict(r) for r in db.execute(CHAIN_QUERY.read_text(encoding="utf-8"))]


def graph(db) -> list[dict]:
    """Every node and relationship, for drawing the graph (decides nothing)."""
    return [dict(r) for r in db.execute(GRAPH_QUERY.read_text(encoding="utf-8"))]


HISTORY_QUERY = """
MATCH (r:Run)
RETURN r.seq AS seq, r.at AS at, r.rules_version AS rules_version, r.verdict AS verdict,
       r.flag_count AS flag_count,
       [(r)-[:RAISED]->(f:Flag) | {n: f.n, rule: f.rule, severity: f.severity, summary: f.summary,
         steps: f.steps, question: f.question,
         pages: [(f)-[:EVIDENCED_BY]->(p:SourcePage) | p.id],
         deeds: [(f)-[:POINTS_AT]->(d:Deed) | d.id]}] AS flags
ORDER BY seq"""


def history(db) -> list[dict]:
    """Every check run stored in this Relate file, oldest first, with the findings each raised."""
    runs = [dict(r) for r in db.execute(HISTORY_QUERY)]
    for i, r in enumerate(runs, 1):
        r["seq"] = r["seq"] or i                     # files written before runs were numbered
        r["flags"] = sorted(r["flags"], key=lambda f: f["n"])
    return runs


def read_history(path: Path) -> list[dict]:
    """The run history of an existing .rl file (empty if there is none or it can't be read)."""
    if not path.is_file():
        return []
    try:
        with relate.connect(str(path), read_only=True) as db:
            return history(db)
    except Exception:  # an unreadable old file must not stop a fresh check
        return []


def restore_history(db, runs: list[dict]) -> None:
    """Write earlier runs back after the graph is rebuilt from facts.json. A finding's links to
    pages and documents are re-attached where those still exist."""
    for r in runs:
        _write_run(db, r["seq"], r["at"], r["rules_version"], r["verdict"], r["flags"])


def save_run(db, flags: list[dict], result: str) -> int:
    """Append this run to the .rl file (earlier runs are kept). Returns its number."""
    seq = 1 + (list(db.execute("MATCH (r:Run) RETURN max(r.seq) AS m"))[0]["m"] or 0)
    stored = [{"n": i, "rule": f["rule"], "severity": f["severity"], "summary": f["summary"],
               "steps": " -> ".join(f["steps"]), "question": f.get("question", ""),
               "pages": f["pages"], "deeds": f["deeds"]} for i, f in enumerate(flags)]
    _write_run(db, seq, datetime.now(timezone.utc).isoformat(timespec="seconds"), RULES_VERSION, result, stored)
    return seq


def _write_run(db, seq, at, rules_version, result, flags) -> None:
    db.execute("CREATE (:Run {seq:$seq, at:$at, rules_version:$v, verdict:$verdict, flag_count:$n})",
               {"seq": seq, "at": at, "v": rules_version, "verdict": result, "n": len(flags)})
    for f in flags:
        db.execute(
            """MATCH (r:Run {seq:$seq})
               CREATE (r)-[:RAISED]->(fl:Flag {n:$n, rule:$rule, severity:$sev, summary:$summary,
                                               steps:$steps, question:$q})
               WITH fl UNWIND $pages AS pid
               MATCH (p:SourcePage {id:pid}) CREATE (fl)-[:EVIDENCED_BY]->(p)""",
            {"seq": seq, "n": f["n"], "rule": f["rule"], "sev": f["severity"], "summary": f["summary"],
             "steps": f["steps"], "q": f["question"] or "", "pages": f["pages"] or ["__none__"]},
        )
        db.execute(
            """MATCH (:Run {seq:$seq})-[:RAISED]->(fl:Flag {n:$n}) UNWIND $deeds AS did
               MATCH (d:Deed {id:did}) CREATE (fl)-[:POINTS_AT]->(d)""",
            {"seq": seq, "n": f["n"], "deeds": f["deeds"] or ["__none__"]},
        )
