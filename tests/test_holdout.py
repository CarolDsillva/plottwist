"""docs/HOLDOUT.md must describe a fresh run of the frozen checks on packets/holdout/.
(It checks the report is current, not that every case passes: a miss would stay in the report.)"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import run_holdout  # noqa: E402


def test_holdout_has_15_cases_across_every_region():
    answers = json.loads((ROOT / "packets/holdout/answers.json").read_text(encoding="utf-8"))
    regions = {p.stem for p in (ROOT / "regions").glob("*.json")}
    assert len(answers) == 15 and {a["region"] for a in answers.values()} == regions
    for slug in answers:
        for page in (ROOT / "packets/holdout" / slug / "pages").glob("*.md"):
            assert page.read_text(encoding="utf-8").startswith("**FICTIONAL SAMPLE DOCUMENT.**")


def test_holdout_report_is_current():
    doc = (ROOT / "docs/HOLDOUT.md").read_text(encoding="utf-8")
    for r in run_holdout.run():
        row = next(line for line in doc.splitlines() if line.startswith(f"| `{r['slug']}`"))
        assert row.endswith("| yes |" if r["match"] else "| **no** |"), r["slug"]
