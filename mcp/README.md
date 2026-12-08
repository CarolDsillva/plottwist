# Plot Twist MCP server

Lets an AI assistant (Claude Desktop, Claude Code, or any MCP client) run Plot Twist's
checks and look inside a packet's Relate graph. **All sample packets are fictional.
Not legal advice.**

The assistant can explain findings, but it cannot change them. The verdict comes only
from the fixed Cypher rules in `plottwist/rules/`. Graph queries run on a read-only
Relate connection, so Relate itself refuses any write. Every call rebuilds the graph in
a temporary folder, so your packet files are never changed.

## Tools

| Tool | What it does |
|------|--------------|
| `list_packets` | Lists the packets you can check |
| `check_packet(packet)` | Runs every check and returns the verdict, findings, steps, source pages and questions |
| `read_page(packet, page_id)` | Returns the full text of one source page, such as `p05` |
| `query_graph(packet, cypher)` | Read-only Cypher on the packet's graph (max 200 rows, 10 s) |

## Set up

```
pip install -e ".[mcp]"
```

**Claude Code:**
```
claude mcp add plot-twist -- plottwist mcp
```

**Claude Desktop:** add this to `claude_desktop_config.json` (an example is in
[claude_desktop_config.example.json](claude_desktop_config.example.json)). On Windows,
if Claude Desktop can't find `plottwist`, use the full path from `where plottwist`.
```json
{ "mcpServers": { "plot-twist": { "command": "plottwist", "args": ["mcp"] } } }
```

To serve a different packets folder, use `plottwist mcp --packets <folder>`.

## Questions to try

1. "Check the hosakere packet. Should I pay for this land?"
2. "Which document breaks the chain in hosakere? Show me the page it comes from."
3. "In hosakere, list every sale with its date, seller and buyer, oldest first."
4. "Who are Lakshmamma's legal heirs, and did each of them sign the 2018 sale?"
5. "In split-plot, how much land was sold out of Survey No. 88, plot by plot?"
