"""The checks are frozen: the hash of plottwist/rules/*.cypher + plottwist/checks.py must match
plottwist/rules/FROZEN.txt. If this fails, a rule changed after the freeze, and the hold-out
results in docs/HOLDOUT.md no longer describe the code."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from freeze_rules import read_frozen, rules_hash, rules_version  # noqa: E402

from plottwist.checks import RULES_VERSION  # noqa: E402


def test_rules_match_the_frozen_hash():
    assert rules_hash() == read_frozen()["sha256"]


def test_frozen_version_is_the_running_version():
    assert read_frozen()["rules_version"] == rules_version() == RULES_VERSION
