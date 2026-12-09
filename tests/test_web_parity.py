"""The browser demo (web/engine.js on relate-wasm) must give exactly the same
verdict and findings as the Python CLI, for every sample packet.

Skipped when Node is not installed."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from plottwist.checks import RULES_DIR, check

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
PACKETS = sorted(p.name for p in (ROOT / "packets").iterdir() if (p / "facts.json").exists())

needs_node = pytest.mark.skipif(shutil.which("node") is None, reason="needs node")


def test_web_engine_lists_every_rule_file():
    text = (WEB / "engine.js").read_text(encoding="utf-8")
    listed = text.split("RULE_FILES = [", 1)[1].split("]", 1)[0]
    names = [n.strip().strip('",') for n in listed.split() if n.strip().strip('",')]
    assert names == sorted(p.name for p in RULES_DIR.glob("*.cypher"))


@needs_node
@pytest.mark.parametrize("packet", PACKETS)
def test_browser_and_python_agree(packet, tmp_path):
    shutil.copytree(ROOT / "packets" / packet, tmp_path / packet)
    py = check(tmp_path / packet)
    out = subprocess.run(["node", str(WEB / "parity.mjs"), str(tmp_path / packet / "facts.json")],
                         capture_output=True, text=True, check=True, cwd=WEB)
    js = json.loads(out.stdout)
    assert js["verdict"] == py["verdict"]
    assert js["flags"] == py["flags"]
    assert js["chain"] == py["chain"]
    assert js["graph"] == py["graph"]


@needs_node
def test_browser_uses_the_same_words_as_the_cli_and_report():
    from plottwist.checks import SEVERITY_LABEL, SEVERITY_ORDER
    from plottwist.report import VERDICT_NOTE

    out = subprocess.run(
        ["node", "--input-type=module", "-e",
         'import * as e from "./engine.js";'
         "console.log(JSON.stringify([e.SEVERITY_LABEL, e.VERDICT_NOTE, e.SEVERITY_ORDER]))"],
        capture_output=True, text=True, check=True, cwd=WEB)
    assert json.loads(out.stdout) == [SEVERITY_LABEL, VERDICT_NOTE, SEVERITY_ORDER]


@needs_node
def test_browser_and_python_agree_when_a_death_date_is_missing(tmp_path):
    d = tmp_path / "nodeath"
    shutil.copytree(ROOT / "packets" / "us-poa-after-death", d)
    facts = json.loads((d / "facts.json").read_text())
    facts["deaths"][0]["date"] = None
    (d / "facts.json").write_text(json.dumps(facts))
    py = check(d)
    out = subprocess.run(["node", str(WEB / "parity.mjs"), str(d / "facts.json")],
                         capture_output=True, text=True, check=True, cwd=WEB)
    assert json.loads(out.stdout)["flags"] == py["flags"]


@needs_node
@pytest.mark.parametrize("packet", PACKETS)
def test_chain_marks_exactly_the_documents_the_findings_point_at(packet, tmp_path):
    shutil.copytree(ROOT / "packets" / packet, tmp_path / packet)
    py = check(tmp_path / packet)
    script = ('import { chainSteps } from "../plottwist/templates/chain.js";'
              'let s = ""; process.stdin.on("data", (d) => s += d);'
              'process.stdin.on("end", () => { const r = JSON.parse(s);'
              ' console.log(JSON.stringify(chainSteps(r.chain, r.flags))); });')
    out = subprocess.run(["node", "--input-type=module", "-e", script], input=json.dumps(py),
                         capture_output=True, text=True, check=True, cwd=WEB)
    steps = json.loads(out.stdout)
    deeds = [r for r in py["chain"] if r["kind"] == "deed"]
    assert len(steps) == len(py["chain"])
    assert steps[-1]["kind"] == "offer"  # the sale being checked comes last
    for row, step in zip(py["chain"], steps):
        if row["kind"] != "deed":
            continue
        expected = sorted(f["rule"] for f in py["flags"] if row["id"] in f["deeds"])
        assert sorted(b["rule"] for b in step["badges"]) == expected
    if not py["flags"]:
        assert not any(s["badges"] for s in steps)
    assert len(deeds) == len(json.loads((ROOT / "packets" / packet / "facts.json").read_text())["deeds"])
