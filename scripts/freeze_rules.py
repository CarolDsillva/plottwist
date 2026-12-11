"""Freeze the checks: one SHA-256 over every plottwist/rules/*.cypher file plus plottwist/checks.py.

    python scripts/freeze_rules.py          # write plottwist/rules/FROZEN.txt
    python scripts/freeze_rules.py --show   # print the current hash only

tests/test_frozen_rules.py fails if the files no longer match FROZEN.txt. Line endings are
normalised before hashing, so a Windows checkout (CRLF) and a Linux one (LF) give the same hash.
"""
from __future__ import annotations

import hashlib
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RULES = ROOT / "plottwist" / "rules"
CHECKS = ROOT / "plottwist" / "checks.py"
FROZEN = RULES / "FROZEN.txt"


def frozen_files() -> list[Path]:
    return sorted([*RULES.glob("*.cypher"), CHECKS], key=lambda p: p.relative_to(ROOT).as_posix())


def rules_hash() -> str:
    h = hashlib.sha256()
    for p in frozen_files():
        h.update(p.relative_to(ROOT).as_posix().encode() + b"\0")
        h.update(p.read_bytes().replace(b"\r\n", b"\n") + b"\0")
    return h.hexdigest()


def rules_version() -> str:
    for line in CHECKS.read_text(encoding="utf-8").splitlines():
        if line.startswith("RULES_VERSION"):
            return line.split("=", 1)[1].strip().strip("\"'")
    raise SystemExit("RULES_VERSION not found in checks.py")


def read_frozen() -> dict[str, str]:
    out = {}
    for line in FROZEN.read_text(encoding="utf-8").splitlines():
        if ":" in line and not line.startswith("#"):
            k, v = line.split(":", 1)
            out[k.strip()] = v.strip()
    return out


def main() -> None:
    if "--show" in sys.argv:
        print(rules_hash())
        return
    files = "\n".join(f"#   {p.relative_to(ROOT).as_posix()}" for p in frozen_files())
    FROZEN.write_text(
        "# Frozen checks. Written by scripts/freeze_rules.py; checked by tests/test_frozen_rules.py.\n"
        "# The hold-out cases (packets/holdout/) were written after this freeze.\n"
        f"# Files hashed (sorted by path, line endings normalised):\n{files}\n"
        f"sha256: {rules_hash()}\n"
        f"date: {date.today().isoformat()}\n"
        f"rules_version: {rules_version()}\n", encoding="utf-8")
    print(f"froze rules v{rules_version()}: {rules_hash()}")


if __name__ == "__main__":
    main()
