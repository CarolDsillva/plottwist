"""The MCP server: right answers, read-only, never touches the packets folder."""
import asyncio
import hashlib
import json
import sys
from pathlib import Path

import pytest

pytest.importorskip("mcp")

from plottwist import mcp_server as m  # noqa: E402

PACKETS = Path(__file__).resolve().parents[1] / "packets"


def _fingerprint():
    return {p.relative_to(PACKETS).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(PACKETS.rglob("*")) if p.is_file()}


def test_list_packets():
    names = [p["packet"] for p in m.list_packets()]
    assert names == ["clean", "hosakere", "split-plot"]
    assert all(p["fictional"] for p in m.list_packets())


def test_check_packet_matches_cli_and_leaves_packets_untouched():
    before = _fingerprint()
    r = m.check_packet("hosakere")
    assert r["verdict"] == "STOP"
    assert {f["rule"] for f in r["flags"]} == {"R3", "R5", "R6", "R7"}
    assert "Not legal advice" in r["note"] and "Fictional" in r["note"]
    assert m.check_packet("clean")["verdict"] == "NO PROBLEMS FOUND"
    assert _fingerprint() == before


def test_query_graph_reads():
    rows = m.query_graph("hosakere", "MATCH (p:Party)-[:DIED_ON]->(e:Event) RETURN p.name AS who, e.date AS d")["rows"]
    assert rows == [{"who": "Lakshmamma", "d": "2016-02-02"}]
    node = m.query_graph("hosakere", "MATCH (d:Deed {id:'d1994_sale'}) RETURN d")["rows"][0]["d"]
    assert node["labels"] == ["Deed"] and node["properties"]["type"] == "Sale"


def test_query_graph_refuses_writes():
    before = _fingerprint()
    for q in ["CREATE (:Party {id:'x', name:'Mallory'})", "MATCH (d:Deed) DETACH DELETE d",
              "MATCH (e:Event) SET e.date = date('2030-01-01')"]:
        with pytest.raises(Exception, match="(?i)read.?only|write"):
            m.query_graph("hosakere", q)
    assert _fingerprint() == before


def test_query_graph_caps_rows():
    r = m.query_graph("hosakere", "UNWIND range(1, 1000) AS i RETURN i")
    assert r["truncated"] and len(r["rows"]) == m.MAX_ROWS


@pytest.mark.parametrize("bad", ["../hosakere", "..", "hosakere/../clean", "C:/Windows", "nope"])
def test_only_known_packets(bad):
    with pytest.raises(ValueError, match="Unknown packet"):
        m.check_packet(bad)


def test_read_page():
    assert "Death" in m.read_page("hosakere", "p05")["text"]
    with pytest.raises(ValueError, match="Unknown page"):
        m.read_page("hosakere", "../../facts.json")


def test_end_to_end_over_stdio():
    """Start `plottwist mcp` as a real subprocess and talk MCP to it."""
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client

    async def talk():
        params = StdioServerParameters(command=sys.executable, args=["-m", "plottwist.cli", "mcp"])
        async with stdio_client(params) as (read, write), ClientSession(read, write) as s:
            await s.initialize()
            tools = sorted(t.name for t in (await s.list_tools()).tools)
            res = await s.call_tool("check_packet", {"packet": "split-plot"})
            bad = await s.call_tool("query_graph", {"packet": "hosakere", "cypher": "CREATE (:X)"})
            return tools, json.loads(res.content[0].text), bad.isError

    tools, result, write_was_error = asyncio.run(talk())
    assert tools == ["check_packet", "list_packets", "query_graph", "read_page"]
    assert result["verdict"] == "STOP"
    assert [f["rule"] for f in result["flags"]] == ["R1", "R2", "R4"]
    assert write_was_error
