"""Command line: load a packet, check it, print the verdict."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import relate

from .checks import run_checks, save_run, verdict
from .loader import load

LABEL = {"high": "HIGH", "medium": "MEDIUM", "cant_check": "CAN'T CHECK"}


def _print(flags, result, packet_name):
    print(f"\nPacket: {packet_name}")
    print(f"Verdict: {result}   ({len(flags)} finding{'s' if len(flags) != 1 else ''})\n")
    for i, f in enumerate(flags, 1):
        print(f"{i}. [{LABEL.get(f['severity'], f['severity'])}] {f['rule']}: {f['summary']}")
        for s in f["steps"]:
            print(f"     - {s}")
        if f["pages"]:
            print(f"     Source pages: {', '.join(f['pages'])}")
        if f.get("question"):
            print(f"     Ask the seller: {f['question']}")
        print()
    print("Sample data is fictional. This is not legal advice.\n")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="soldtwice")
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("load", help="build packet.rl from a packet folder")
    a.add_argument("packet")
    c = sub.add_parser("check", help="run all checks on a packet folder or .rl file")
    c.add_argument("target")
    c.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)

    if args.cmd == "load":
        load(args.packet)
        print(f"Saved {Path(args.packet) / 'packet.rl'}")
        return 0

    target = Path(args.target)
    if target.is_dir():
        db = load(target)
    else:
        db = relate.connect(str(target))
    name = list(db.execute("MATCH (p:Packet) RETURN p.name AS n"))[0]["n"]
    flags = run_checks(db)
    result = verdict(flags)
    save_run(db, flags, result)
    if args.json:
        print(json.dumps({"packet": name, "verdict": result, "flags": flags}, indent=2))
    else:
        _print(flags, result, name)
    return 0


if __name__ == "__main__":
    sys.exit(main())
