# Plot Twist MCP server

Lets an AI assistant (Claude Desktop, Claude Code, or any MCP client) run Plot Twist's
checks and look inside a packet's Relate graph. It can also read a document you give it and
**propose** facts for you to confirm. **All sample packets are fictional. Not legal advice.**

The assistant can explain findings, but it cannot change them. The verdict comes only
from the fixed Cypher rules in `plottwist/rules/`. Graph queries run on a read-only
Relate connection, so Relate itself refuses any write. Every check rebuilds the graph in
a temporary folder, so your packet files are never changed.

## Tools

| Tool | What it does |
|------|--------------|
| `list_packets` | Lists the packets you can check |
| `check_packet(packet)` | Runs every check and returns the verdict, findings, steps, source pages and questions |
| `read_page(packet, page_id)` | Returns the full text of one source page, such as `p05` |
| `query_graph(packet, cypher)` | Read-only Cypher on the packet's graph (max 200 rows, 10 s) |
| `start_draft(title, region)` | Starts a draft case for your own documents (`in`, `us` or `ke`) |
| `propose_facts(draft, document_name, document_text, excerpt, facts)` | Proposes the facts one document states (people, plots, deeds, deaths, heirs, the sale on offer) |
| `show_draft(draft)` | Shows what has been proposed so far |

## Reading your own documents into a case

Typing in every deed is the slow part. With the draft tools the assistant does the reading,
and you do the checking:

1. In Claude Desktop, attach the seller's documents (PDFs, photos or pasted text) and ask:
   *"Start a Plot Twist draft for plot 47/2 in India and propose the facts from these documents."*
2. The assistant calls `start_draft`, then `propose_facts` once per document. Each fact keeps
   the line it came from and the document's full text.
3. In the Plot Twist web app, open **My investigations, Import** and choose the draft file
   (in `drafts/` in this repo, or the folder you gave `--drafts`).
4. A banner says how many facts are waiting. **Review proposed facts** shows each one next to
   the document's own words: **Accept** or **Reject**. Until you have dealt with them the case
   shows *Confirm facts first* instead of a verdict.
5. Every accepted fact joins the case and the checks run again.

What the assistant can't do: confirm anything, run the checks on proposed facts, decide that
two names are the same person (the checks ask you that), or touch `packets/`. Draft files are
JSON in the drafts folder, which git ignores.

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
if Claude Desktop can't find `plottwist`, use the full path from `where.exe plottwist`. In PowerShell,
type `where.exe`: plain `where` is a different command. The file opens with
`notepad "$env:APPDATA\Claude\claude_desktop_config.json"`.
```json
{ "mcpServers": { "plot-twist": { "command": "plottwist", "args": ["mcp"] } } }
```

To serve a different packets folder, use `plottwist mcp --packets <folder>`; to keep drafts
elsewhere, `--drafts <folder>`.

## Questions to try

1. "Check the in-heir-missing packet. Should I pay for this land?"
2. "Which document breaks the chain in in-heir-missing? Show me the page it comes from."
3. "In in-village, list every sale of Survey No. 47/2 with its date, seller and buyer, oldest first."
4. "In us-impersonated-seller, who signed the sale, and were they alive on that date?"
5. "In in-oversold-split, how much land was sold out of the parent plot, plot by plot?"
6. "Here are the deeds for a plot I'm buying (attached). Start a draft and propose the facts."
