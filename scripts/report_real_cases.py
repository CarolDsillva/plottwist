"""Run the checks on every court-based case and write docs/REAL_CASES.md.

    python scripts/report_real_cases.py
"""
from __future__ import annotations

import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from plottwist.checks import check  # noqa: E402

CASES = ROOT / "packets" / "real_cases"


def fired(slug: str) -> tuple[list[str], str]:
    """Check a copy, so the committed packet is never written to."""
    with tempfile.TemporaryDirectory() as tmp:
        dst = Path(tmp) / slug
        shutil.copytree(CASES / slug, dst)
        r = check(dst)
    rules = sorted({f["rule"] for f in r["flags"] if f["rule"] != "R6"})
    return rules, r["verdict"]


def main() -> None:
    index = json.loads((CASES / "index.json").read_text(encoding="utf-8"))
    rows, hits = [], 0
    for c in index:
        got, verdict = fired(c["slug"])
        ok = got == sorted(c["expect"])
        hits += ok
        expect = ", ".join(c["expect"]) or "none (look-alike or known limit)"
        rows.append(f"| [{c['slug']}](../packets/real_cases/{c['slug']}/source.md) | {c['problem']} | "
                    f"[{c['court']}, {c['year']}]({c['url']}) | {expect} | {', '.join(got) or 'none'} "
                    f"({verdict}) | {'yes' if ok else 'NO'} |")
    text = "\n".join([
        "# Real cases",
        "",
        "Each packet follows the order of events in a published court judgment or US Department of "
        "Justice press release. Every person, place, plot number and exact date is changed; only the "
        "order of events and the rough gaps between them are kept. Each folder's `source.md` links "
        "the source and summarises it in our own words.",
        "",
        "Written by `python scripts/report_real_cases.py` (the cases come from "
        "`python scripts/make_real_cases.py`). These cases were written and checked before the rules "
        "were frozen, so they show coverage, not an unseen test. The unseen test is "
        "[HOLDOUT.md](HOLDOUT.md).",
        "",
        "| Case | Problem | Source | Check that should fire | Checks that fired (verdict) | Match |",
        "|---|---|---|---|---|---|",
        *rows,
        "",
        f"**{hits} of {len(index)}** cases matched. R6 (same-person questions) is left out of the "
        "comparison because it asks rather than flags.",
        "",
        "A flag means \"ask about this before paying\", not a court finding. In the revocation case the "
        "court upheld the sale because the cancellation was not proved to have reached the buyer; the "
        "papers still show a sale after a registered cancellation. The living-owner impersonation case "
        "is a known limit: nothing in the papers is wrong, so only checking the seller's identity "
        "catches it.",
        "",
        "Sample data is fictional. This is not legal advice.",
        "",
    ])
    (ROOT / "docs" / "REAL_CASES.md").write_text(text, encoding="utf-8")
    print(f"{hits}/{len(index)} matched; wrote docs/REAL_CASES.md")


if __name__ == "__main__":
    main()
