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
# every packet, including nested ones (packets/real_cases/<slug>, packets/holdout/<slug>)
PACKETS = sorted(f.parent.relative_to(ROOT / "packets").as_posix()
                 for f in (ROOT / "packets").glob("**/facts.json"))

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
    assert js["flags"] == py["flags"] and js["elsewhere"] == py["elsewhere"]
    assert js["chain"] == py["chain"]
    assert js["graph"] == py["graph"]
    assert js["coverage"] == py["coverage"]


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


def _broken_case():
    """One of every reference problem check_references() knows about."""
    f = json.loads((ROOT / "packets" / "us-poa-after-death" / "facts.json").read_text())
    f["deeds"].append(dict(f["deeds"][0]))                         # deed id used twice
    f["deeds"][1]["grantees"] = ["nobody"]                          # unknown party
    f["deeds"][2]["under_poa"] = "no-such-deed"                     # unknown deed
    f["deeds"][2]["page"] = "p999"                                  # unknown page
    f["parcels"][0]["parent"] = "no-such-parcel"                    # unknown parent
    f["deaths"].append({"party": f["deaths"][0]["party"], "date": None, "page": "p001"})  # two deaths
    f["heirs"] = [{"heir": "ghost", "of": f["deaths"][0]["party"], "page": "p404"}]
    f["identity"] = [{"a": "ghost", "b": "ghost", "same": True}]
    f["proposed_sale"] = {"seller": "ghost", "parcel": "nowhere", "page": "p404"}
    return f


@needs_node
@pytest.mark.parametrize("case", ["broken", "no offer yet", "sample"])
def test_browser_and_python_report_the_same_reference_problems(case, tmp_path):
    from plottwist.schema import Packet
    if case == "broken":
        facts = _broken_case()
    else:
        facts = json.loads((ROOT / "packets" / "us-clean" / "facts.json").read_text())
        if case == "no offer yet":
            facts["proposed_sale"] = None
    path = tmp_path / "facts.json"
    path.write_text(json.dumps(facts))
    out = subprocess.run(["node", str(WEB / "parity.mjs"), str(path), "--validate"],
                         capture_output=True, text=True, check=True, cwd=WEB)
    py = Packet.model_validate(facts).check_references()
    assert json.loads(out.stdout) == py
    assert (len(py) >= 10) if case == "broken" else (py == [])


@needs_node
def test_a_case_with_no_sale_being_checked_still_runs(tmp_path):
    d = tmp_path / "new"
    shutil.copytree(ROOT / "packets" / "us-clean", d)
    facts = json.loads((d / "facts.json").read_text())
    facts["proposed_sale"] = None
    (d / "facts.json").write_text(json.dumps(facts))
    py = check(d)
    js = json.loads(subprocess.run(["node", str(WEB / "parity.mjs"), str(d / "facts.json")],
                                   capture_output=True, text=True, check=True, cwd=WEB).stdout)
    assert py["verdict"] == js["verdict"] == "NO PROBLEMS FOUND"
    assert js["graph"] == py["graph"]
    assert js["coverage"] == py["coverage"]


@needs_node
def test_browser_and_python_agree_after_same_person_answers(tmp_path):
    """Answer every 'same person?' question in the village (half yes, half no) and compare again."""
    d = tmp_path / "village"
    shutil.copytree(ROOT / "packets" / "in-village", d)
    first = check(d)
    pairs = [(f["missing"][0]["from"], f["missing"][0]["to"]) for f in first["flags"] + first["elsewhere"] if f["rule"] == "R6"]
    assert len(pairs) >= 5
    facts = json.loads((d / "facts.json").read_text(encoding="utf-8"))
    facts["identity"] = [{"a": a, "b": b, "same": i % 2 == 0} for i, (a, b) in enumerate(pairs)]
    (d / "facts.json").write_text(json.dumps(facts), encoding="utf-8")
    py = check(d)
    out = subprocess.run(["node", str(WEB / "parity.mjs"), str(d / "facts.json")],
                         capture_output=True, text=True, check=True, cwd=WEB)
    js = json.loads(out.stdout)
    assert not any(f["rule"] == "R6" for f in py["flags"] + py["elsewhere"])   # every question was answered
    assert js["flags"] == py["flags"] and js["elsewhere"] == py["elsewhere"] and js["graph"] == py["graph"] and js["verdict"] == py["verdict"]
    rels = {g["rel"] for g in py["graph"] if g["kind"] == "edge"}
    assert {"SAME_AS", "NOT_SAME"} <= rels


@needs_node
def test_tracing_the_demo_case_changes_nothing_and_records_every_query():
    """The guided demo replays the queries Relate ran. Recording them must not change the
    answer, and every rule file must show up once, in order."""
    facts = ROOT / "packets" / "us-impersonated-seller" / "facts.json"
    run = lambda *extra: json.loads(subprocess.run(["node", str(WEB / "parity.mjs"), str(facts), *extra],
                                                   capture_output=True, text=True, check=True, cwd=WEB).stdout)
    plain, traced = run(), run("--trace")
    assert traced["flags"] == plain["flags"] and traced["verdict"] == plain["verdict"] == "STOP"
    trace = traced["trace"]
    rule_texts = [p.read_bytes().decode("utf-8") for p in sorted(RULES_DIR.glob("*.cypher"))]   # as served: CRLF kept
    assert [q["query"] for q in trace["rules"]] == rule_texts
    assert any("CREATE (d:Deed" in q["query"] for q in trace["load"])
    assert any("FULLTEXT INDEX party_name" in q["query"] for q in trace["match"])
    assert all(q["ms"] >= 0 for part in trace.values() for q in part)
