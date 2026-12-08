"""Command line: load a packet, check it, print the verdict."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import report
from .checks import SEVERITY_LABEL as LABEL
from .checks import check
from .loader import load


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
    ap = argparse.ArgumentParser(prog="plottwist")
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("load", help="build packet.rl from a packet folder")
    a.add_argument("packet")
    c = sub.add_parser("check", help="run all checks on a packet folder or .rl file")
    c.add_argument("target")
    c.add_argument("--json", action="store_true", help="print the result as JSON")
    r = sub.add_parser("report", help="check a packet and save a one-file HTML report")
    r.add_argument("target")
    r.add_argument("-o", "--out", default="report.html", help="where to save it (default report.html)")
    m = sub.add_parser("mcp", help="run the MCP server (stdio) for Claude Desktop / Claude Code")
    m.add_argument("--packets", help="folder of packets to serve (default: this repo's packets/)")
    args = ap.parse_args(argv)

    if args.cmd == "mcp":
        try:
            from .mcp_server import serve
        except ImportError:
            print('The MCP server needs the mcp package: pip install -e ".[mcp]"', file=sys.stderr)
            return 1
        serve(args.packets)
        return 0

    if args.cmd == "load":
        load(args.packet)
        print(f"Saved {Path(args.packet) / 'packet.rl'}")
        return 0

    result = check(args.target)
    if args.cmd == "report":
        out = report.write(result, args.out)
        print(f"Verdict: {result['verdict']}. Report saved to {out}")
        return 0
    if args.json:
        print(json.dumps({"packet": result["name"], "verdict": result["verdict"],
                          "flags": result["flags"]}, indent=2))
    else:
        _print(result["flags"], result["verdict"], result["name"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
