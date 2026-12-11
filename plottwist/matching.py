"""Suggest names that may belong to the same person, with the reasons.

How a pair is found and judged (web/engine.js suggestMatches() is a line-by-line port;
tests/test_web_parity.py keeps the two equal):

1. Candidates come from Relate's full-text fuzzy index ("Gowramma~" also finds "Gauramma").
2. The names must be alike: the given (first) names match, and the name as a whole is at
   least NAME_MIN similar (edit distance, word by word; "W." matches "Wanjiru").
3. No identity clue from the region pack may disagree. A different father's name (India),
   a different middle initial or Jr/Sr (US) rules a pair out: they are different people.
4. At least one more thing must agree: an identity clue (same father's name, same middle
   initial, a shared surname), or both names appear on the papers for the same plot.
   A similar name alone is never enough.
5. Pairs the user already answered (NOT_SAME, or SAME_AS directly or through a chain of answers) are left alone.

Suggestions are written into the graph as (:Party)-[:MAYBE_SAME {score, reasons, deeds,
parcels}]->(:Party). Rule R6 reports them, and rule R1 accepts a land acquisition by a
suggested match (so the question is "same person?", not "seller never owned it").
"""
from __future__ import annotations

import re

NAME_MIN = 0.75

SEARCH = ("MATCH (n:Party) SEARCH n IN (FULLTEXT INDEX party_name FOR $q LIMIT 10) SCORE AS score "
          "WHERE n.id <> $id RETURN n.id AS id")

SHARED_PLOTS = """
MATCH (a:Party {id:$a})-[:GRANTOR|GRANTEE]-(d1:Deed)-[:CONVEYS]->(c:Parcel)<-[:CONVEYS]-(d2:Deed)-[:GRANTOR|GRANTEE]-(b:Party {id:$b})
RETURN c.id AS id, c.label AS label, collect(DISTINCT d1.id) + collect(DISTINCT d2.id) AS deeds
ORDER BY id
"""

ANSWERED = """
MATCH (a:Party)-[:NOT_SAME]-(b:Party) RETURN a.id AS a, b.id AS b
UNION
MATCH (a:Party)-[:SAME_AS*1..]-(b:Party) WHERE a <> b RETURN a.id AS a, b.id AS b
"""


def words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def lev(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def word_sim(a: str, b: str) -> float:
    if len(a) == 1 or len(b) == 1:            # an initial matches a word starting with it
        return 0.9 if a[0] == b[0] else 0.0
    return 1 - lev(a, b) / max(len(a), len(b))


def name_sim(a: str, b: str) -> float:
    """0..1. The first words must match; then each word of the shorter name is paired
    with its best match in the longer one (so a dropped middle name or surname is fine)."""
    wa, wb = words(a), words(b)
    if not wa or not wb or word_sim(wa[0], wb[0]) < NAME_MIN:
        return 0.0
    short, long_ = (wa, wb) if len(wa) <= len(wb) else (wb, wa)
    return sum(max(word_sim(w, x) for x in long_) for w in short) / len(short)


def compare_clue(clue: dict, a: dict, b: dict) -> str | None:
    """'same', 'conflict' or None (unknown: one side doesn't have it, or it can't decide)."""
    va, vb = (a.get(clue["key"]) or "").strip(), (b.get(clue["key"]) or "").strip()
    if not va or not vb:
        return None
    how = clue.get("compare", "same")
    if how == "initial":
        agree = words(va)[:1] and words(vb)[:1] and words(va)[0][0] == words(vb)[0][0]
    elif how == "overlap":
        agree = any(word_sim(x, y) >= NAME_MIN for x in words(va) for y in words(vb))
    else:
        agree = name_sim(va, vb) >= NAME_MIN
    if agree:
        return "same"
    return "conflict" if clue.get("conflict") else None


def pct(x: float) -> int:
    """Round half up (the same in JS; Python's round() rounds half to even)."""
    return int(x * 100 + 0.5)


def fuzzy_query(name: str) -> str:
    return " OR ".join(f"{w}~" for w in words(name) if len(w) > 2) or name


def _key(a: str, b: str) -> str:
    return "|".join(sorted([a, b]))


def suggest(db, region: dict) -> list[dict]:
    people = {r["id"]: r["p"] for r in db.execute(
        "MATCH (p:Party) RETURN p.id AS id, properties(p) AS p ORDER BY id")}
    answered = {_key(r["a"], r["b"]) for r in db.execute(ANSWERED)}
    seen, out = set(), []
    for pid, p in people.items():
        for hit in db.execute(SEARCH, {"q": fuzzy_query(p["name"]), "id": pid}):
            other = people[hit["id"]]
            key = _key(pid, other["id"])
            if key in seen or key in answered:
                continue
            seen.add(key)
            a, b = sorted([p, other], key=lambda x: x["id"])
            sim = name_sim(a["name"], b["name"])
            if sim < NAME_MIN:
                continue
            verdicts = [(c, compare_clue(c, a, b)) for c in region["name_clues"]]
            if any(v == "conflict" for _, v in verdicts):
                continue
            reasons = [f"Names are alike: '{a['name']}' and '{b['name']}' ({pct(sim)}% similar)"]
            evidence = 0
            for c, v in verdicts:
                if v == "same" and c.get("evidence", True):
                    evidence += 1
                    reasons.append(f"Same {c['label'].lower()}: {a[c['key']]}"
                                   + (f" / {b[c['key']]}" if b[c["key"]] != a[c["key"]] else ""))
            plots = [dict(r) for r in db.execute(SHARED_PLOTS, {"a": a["id"], "b": b["id"]})]
            for plot in plots:
                evidence += 1
                reasons.append(f"Both names are on the papers for {plot['label']}")
            if evidence == 0:
                continue
            out.append({"a": a["id"], "b": b["id"], "score": pct(sim) / 100, "reasons": reasons,
                        "parcels": [x["id"] for x in plots],
                        "deeds": sorted({d for x in plots for d in x["deeds"]})})
    out.sort(key=lambda m: (m["a"], m["b"]))
    # Ask each pair of names once: two record pairs that read the same (same names and clues,
    # in either order) are one question (ask=False on the rest). Every suggestion stays in the
    # graph, since R1 may rely on it; the next one is asked once the first is answered.
    def sig(pid: str) -> str:
        p = people[pid]
        return "|".join([p["name"]] + [str(p.get(c["key"]) or "") for c in region["name_clues"]])
    shown = set()
    for m in out:
        k = "||".join(sorted([sig(m["a"]), sig(m["b"])]))
        m["ask"] = k not in shown
        shown.add(k)
    return out


def write(db, suggestions: list[dict]) -> None:
    db.execute("MATCH ()-[m:MAYBE_SAME]->() DELETE m")
    db.execute("""UNWIND $rows AS r
                  MATCH (a:Party {id:r.a}) MATCH (b:Party {id:r.b})
                  CREATE (a)-[:MAYBE_SAME {score:r.score, reasons:r.reasons, deeds:r.deeds,
                                           parcels:r.parcels, ask:r.ask}]->(b)""", {"rows": suggestions})
