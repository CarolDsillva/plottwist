"""The court-based cases in packets/real_cases/: each fires the check its source calls for,
every page says it is based on a published case, and each folder links its source."""
import json
import shutil
from pathlib import Path

import pytest

from plottwist.checks import check

CASES = Path(__file__).resolve().parents[1] / "packets" / "real_cases"
INDEX = json.loads((CASES / "index.json").read_text(encoding="utf-8"))


def test_index_lists_every_case_folder():
    assert sorted(c["slug"] for c in INDEX) == sorted(p.name for p in CASES.iterdir() if p.is_dir())


@pytest.mark.parametrize("case", INDEX, ids=lambda c: c["slug"])
def test_real_case_fires_the_expected_check(case, tmp_path):
    shutil.copytree(CASES / case["slug"], tmp_path / case["slug"])
    r = check(tmp_path / case["slug"])
    assert sorted({f["rule"] for f in r["flags"] if f["rule"] != "R6"}) == sorted(case["expect"])


@pytest.mark.parametrize("case", INDEX, ids=lambda c: c["slug"])
def test_real_case_has_banner_and_source(case):
    d = CASES / case["slug"]
    for page in (d / "pages").glob("*.md"):
        assert page.read_text(encoding="utf-8").startswith(
            "**Based on a published case. Names and details changed.**"), page
    src = (d / "source.md").read_text(encoding="utf-8")
    assert case["url"] in src and str(case["year"]) in src and case["court"] in src
