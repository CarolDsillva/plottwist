"""Run the frozen checks on every hold-out case and compare with packets/holdout/answers.json.

    python scripts/run_holdout.py      # writes docs/HOLDOUT.md, prints the totals

Nothing here changes a rule or an answer. Each case is checked in a temporary copy, so the
committed packets stay as they are. A case matches when both the verdict and the set of problem
rules (R6 "same person?" questions and R0 "can't check" notes count too) are what answers.json says.
"""
from __future__ import annotations

import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from freeze_rules import read_frozen, rules_hash  # noqa: E402

from plottwist.checks import RULES_VERSION, check  # noqa: E402

HOLDOUT = ROOT / "packets" / "holdout"
DOC = ROOT / "docs" / "HOLDOUT.md"



# The freeze the hold-out cases were written against (commit c315d6a, "Freeze rules v1.0.0").
FIRST_SIGHT_HASH = "cf6d1b45587bc2694901a0aca8c8994b1744a3dfec0557f73be53888e86da761"

def run() -> list[dict]:
    answers = json.loads((HOLDOUT / "answers.json").read_text(encoding="utf-8"))
    rows = []
    with tempfile.TemporaryDirectory() as tmp:
        for slug, a in answers.items():
            work = Path(tmp) / slug
            shutil.copytree(HOLDOUT / slug, work, ignore=shutil.ignore_patterns("packet.rl"))
            r = check(work)
            got = sorted({f["rule"] for f in r["flags"]})
            want = a["expected_rules"]
            rows.append({"slug": slug, **a, "got_rules": got, "got_verdict": r["verdict"],
                         "missed": sorted(set(want) - set(got)), "extra": sorted(set(got) - set(want)),
                         "match": got == want and r["verdict"] == a["expected_verdict"]})
    return rows


def _rules(rs: list[str]) -> str:
    return ", ".join(rs) if rs else "none"


def write(rows: list[dict]) -> dict:
    problems = [r for r in rows if r["expected_rules"]]
    cleans = [r for r in rows if not r["expected_rules"]]
    caught = sum(1 for r in problems if not r["missed"])
    false_alarms = [r for r in cleans if r["got_verdict"] != "NO PROBLEMS FOUND"]
    totals = {"cases": len(rows), "matched": sum(r["match"] for r in rows),
              "problems": len(problems), "problems_caught": caught,
              "clean": len(cleans), "clean_passed": len(cleans) - len(false_alarms),
              "false_alarms": len(false_alarms),
              "missed": sum(len(r["missed"]) for r in rows), "extra_flags": sum(len(r["extra"]) for r in rows)}
    frozen = read_frozen()
    lines = [
        "# Hold-out test",
        "",
        "**First sight (rules v1.0.0).** The checks were frozen first (SHA-256 "
        f"`{FIRST_SIGHT_HASH}`). The 15 cases in `packets/holdout/` and their expected answers "
        "(`packets/holdout/answers.json`) were written and committed after that freeze and before any "
        "check ran on them. Result on first sight: **15 of 15** matched, 0 false alarms, 0 misses.",
        "",
        "**This run (rules v"
        f"{frozen['rules_version']}, SHA-256 `{frozen['sha256']}`).** The rules were changed and "
        "re-frozen after a review of the live site: the verdict now covers only the chain of the plot "
        "being checked, same-person questions are asked once per pair of names, and one summary names "
        "the plot. These cases were already known by then, so this re-run only shows the changes broke "
        "nothing; the first-sight result above is the one that counts. Cases and answers were not edited.",
        "",
        "This report is written by `python scripts/run_holdout.py`.",
        "",
        "The hold-out data is fictional and was made by us, so this is an honest check of the rules "
        "on cases they were not tuned on, not proof of how they do on real papers.",
        "",
        f"Hash of the rules this report ran: `{rules_hash()}` "
        f"({'matches the freeze' if rules_hash() == frozen['sha256'] else 'DOES NOT match the freeze'}), "
        f"rules v{RULES_VERSION}.",
        "",
        "## Totals",
        "",
        f"- Cases matching the expected answer exactly (verdict and rules): **{totals['matched']} of {totals['cases']}**",
        f"- Problem cases where every expected problem was found: **{caught} of {len(problems)}**",
        f"- Clean and look-alike cases with no problem reported: **{totals['clean_passed']} of {len(cleans)}**",
        f"- False alarms (a clean case not reported as NO PROBLEMS FOUND): **{len(false_alarms)}**",
        f"- Expected problems missed: **{totals['missed']}**; extra findings: **{totals['extra_flags']}**",
        "",
        "## Per case",
        "",
        "| Case | Region | Kind | Expected | Got | Match |",
        "|---|---|---|---|---|---|",
    ]
    for r in rows:
        lines.append(f"| `{r['slug']}`: {r['what']} | {r['region']} | {r['kind']} | "
                     f"{r['expected_verdict']} ({_rules(r['expected_rules'])}) | "
                     f"{r['got_verdict']} ({_rules(r['got_rules'])}) | {'yes' if r['match'] else '**no**'} |")
    lines += ["", "## Missed problems", ""]
    miss = [r for r in rows if r["missed"]]
    lines += [f"- `{r['slug']}`: expected {_rules(r['missed'])}, not found." for r in miss] or ["None."]
    lines += ["", "## False alarms and extra findings", ""]
    extra = [r for r in rows if r["extra"] or (not r["expected_rules"] and r["got_verdict"] != "NO PROBLEMS FOUND")]
    lines += [f"- `{r['slug']}`: reported {_rules(r['extra'])} ({r['got_verdict']})." for r in extra] or ["None."]
    lines += ["", "Any miss above stays as a known limit of the frozen rules; it was not fixed to improve "
              "these numbers.", "",
              "## What the hold-out run found outside the rules", "",
              "- One display difference between the command line and the browser: an area written as "
              "`2.0` printed as \"2.0 ha\" in Python and \"2 ha\" in the browser (case `ke-h13-oversold-split`, "
              "caught by `tests/test_web_parity.py`). The fix is in how `plottwist/loader.py` reads "
              "numbers. No rule and no answer changed; the frozen hash is unchanged.", "",
              "Sample data is fictional. This is not legal advice.", ""]
    DOC.write_text("\n".join(lines), encoding="utf-8")
    return totals


def main() -> None:
    rows = run()
    totals = write(rows)
    for r in rows:
        print(f"{'ok ' if r['match'] else 'NO '} {r['slug']:34} expected {r['expected_verdict']:18} "
              f"{_rules(r['expected_rules']):6} got {r['got_verdict']:18} {_rules(r['got_rules'])}")
    print(json.dumps(totals))
    print(f"wrote {DOC.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
