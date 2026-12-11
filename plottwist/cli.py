"""Command line: load a packet, check it, print the verdict."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import report
from .checks import SEVERITY_LABEL as LABEL
from .checks import COVERAGE_GAPS, COVERAGE_LABEL, check, read_history
from .loader import load


def _print_result(result):
    _print(result["flags"], result["verdict"], result["name"], result.get("region_name"), result.get("coverage"),
           result.get("run"), result.get("elsewhere"))


def _print(flags, result, packet_name, region_name=None, coverage=None, run=None, elsewhere=None):
    print(f"\nPacket: {packet_name}")
    if region_name:
        print(f"Region: {region_name} (local words come from regions/*.json; the rules are the same everywhere)")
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
    if elsewhere:
        print(f"Elsewhere in these records ({len(elsewhere)}): not on the chain of the plot being checked, "
              "so they don't change the verdict.")
        for f in elsewhere:
            print(f"  - [{LABEL.get(f['severity'], f['severity'])}] {f['rule']}: {f['summary']}")
        print()
    if coverage:
        print("What the papers cover (the checks can only see what is entered):")
        for c in coverage:
            print(f"  {COVERAGE_LABEL.get(c['status'], c['status']):<13} {c['area']}: {c['detail']}")
            if c["ask"] and c["status"] in COVERAGE_GAPS:
                print(f"  {'':<13} Ask for: {c['ask']}")
        print()
    if run:
        print(f"Saved as run {run} in packet.rl (see every run: plottwist history <packet>).")
    print("Plot Twist checks facts typed in from the papers (or imported as JSON); it does not read scans or PDFs.")
    print("Sample data is fictional. This is not legal advice.\n")


def _history(args) -> int:
    """Every check run stored in the packet's Relate file, oldest first."""
    target = Path(args.target)
    path = target / "packet.rl" if target.is_dir() else target
    runs = read_history(path)
    if not runs:
        print(f"No check runs stored in {path}. Run: plottwist check {args.target}")
        return 1
    print(f"\n{len(runs)} check run{'s' if len(runs) != 1 else ''} stored in {path}:\n")
    for r in runs:
        rules = ", ".join(sorted({f["rule"] for f in r["flags"]})) or "none"
        print(f"  run {r['seq']:>3}  {r['at']}  rules {r['rules_version']}  {r['verdict']:<18} findings: {rules}")
    print()
    return 0


def _answer(args) -> int:
    """Store the answer in facts.json (identity list). The loader turns it into a
    SAME_AS or NOT_SAME edge, and the matcher never asks about that pair again."""
    path = Path(args.packet) / "facts.json"
    facts = json.loads(path.read_text(encoding="utf-8"))
    ids = {p["id"] for p in facts["parties"]}
    for pid in (args.a, args.b):
        if pid not in ids:
            print(f"Unknown party id: {pid}", file=sys.stderr)
            return 2
    pair = {args.a, args.b}
    facts["identity"] = [i for i in facts.get("identity", []) if {i["a"], i["b"]} != pair]
    facts["identity"].append({"a": args.a, "b": args.b, "same": args.answer == "same",
                              **({"note": args.note} if args.note else {})})
    path.write_text(json.dumps(facts, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    result = check(args.packet)
    _print_result(result)
    return 0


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
    s = sub.add_parser("answer", help="record whether two names are the same person, then re-check")
    s.add_argument("packet", help="packet folder (its facts.json is updated)")
    s.add_argument("a", help="party id")
    s.add_argument("b", help="party id")
    s.add_argument("answer", choices=["same", "different"])
    s.add_argument("--note", help="why (for example: same ID card)")
    h = sub.add_parser("history", help="list every check run stored in a packet's Relate file")
    h.add_argument("target", help="packet folder or .rl file")
    m = sub.add_parser("mcp", help="run the MCP server (stdio) for Claude Desktop / Claude Code")
    m.add_argument("--packets", help="folder of packets to serve (default: this repo's packets/)")
    m.add_argument("--drafts", help="folder for draft cases read from documents (default: this repo's drafts/)")
    args = ap.parse_args(argv)

    if args.cmd == "mcp":
        try:
            from .mcp_server import serve
        except ImportError:
            print('The MCP server needs the mcp package: pip install -e ".[mcp]"', file=sys.stderr)
            return 1
        serve(args.packets, args.drafts)
        return 0

    if args.cmd == "load":
        load(args.packet)
        print(f"Saved {Path(args.packet) / 'packet.rl'}")
        return 0

    if args.cmd == "answer":
        return _answer(args)
    if args.cmd == "history":
        return _history(args)

    result = check(args.target)
    if args.cmd == "report":
        out = report.write(result, args.out)
        print(f"Verdict: {result['verdict']}. Report saved to {out}")
        return 0
    if args.json:
        print(json.dumps({"packet": result["name"], "verdict": result["verdict"], "run": result["run"],
                          "flags": result["flags"], "coverage": result["coverage"]}, indent=2))
    else:
        _print_result(result)
    return 0


if __name__ == "__main__":
    sys.exit(main())
