from pathlib import Path

from plottwist.checks import run_checks, verdict
from plottwist.loader import load

ROOT = Path(__file__).resolve().parents[1] / "packets"


def _rules(packet, tmp_path):
    db = load(ROOT / packet, tmp_path / "packet.rl")
    flags = run_checks(db)
    return flags, {f["rule"] for f in flags}


def test_clean_packet_has_no_problems(tmp_path):
    flags, _ = _rules("clean", tmp_path)
    assert flags == []
    assert verdict(flags) == "NO PROBLEMS FOUND"


def test_hosakere_finds_the_four_planted_problems(tmp_path):
    flags, rules = _rules("hosakere", tmp_path)
    assert rules == {"R3", "R5", "R6", "R7"}
    assert verdict(flags) == "STOP"


def test_every_flag_cites_a_page(tmp_path):
    flags, _ = _rules("hosakere", tmp_path)
    assert all(f["pages"] for f in flags)
