# Plot Twist: build plan

## Goal
Load a packet of deeds and get a verdict where every problem is shown as a chain
of documents ending at the page it came from.

## Done (Dec 8)
- [x] Relate feasibility test (dates, chains, fuzzy names, single file, browser build exists)
- [x] Package skeleton, schema, loader
- [x] Two fictional packets: `hosakere` (4 planted problems), `clean` (none)
- [x] Checks R0, R1, R2, R3, R5, R6, R7
- [x] Verdict + results saved inside `packet.rl`
- [x] CLI `plottwist load | check [--json]`
- [x] 3 passing tests

## To do, in order
1. [x] **R4 "more land sold than exists"** + a third packet `split-plot` that triggers
   R1, R2 and R4. One test per check (one packet that triggers it, one that doesn't).
2. [x] **HTML report** (`plottwist report <packet> -o report.html`, Jinja2, works offline):
   - verdict banner; one card per finding with its steps drawn as a simple chain;
     the cited page text beside it; the question to ask the seller;
   - "Sample data is fictional. Not legal advice." footer.
3. [x] **Browser demo** in `web/` with no install (GitHub Pages):
   - uses `@relate/relate-wasm` in a worker, loads `facts.json` into `:memory:`,
     runs the same `.cypher` files, shows the same report;
   - lets the viewer change one date (the death date) and re-run, to show the
     verdict change live.
4. [x] **MCP**: `relate serve --mcp` doesn't exist in relate-db 1.5.0, so `plottwist mcp` is our own
   read-only MCP server (Python, official `mcp` SDK). See `mcp/README.md`.
   Add `mcp/claude_desktop_config.example.json` and 5 example questions. Test it.
5. **Optional extraction** (`plottwist extract <packet>`): reads `pages/*.md` with
   an LLM (key from `.env`, `.env.example` committed), proposes `facts.json` with
   `"status":"proposed"`, and a person confirms it. Skip if short on time.
6. [x] **README** (judges grade this):
   - pitch, the problem with sources, what's real vs fictional;
   - a 3-command quickstart;
   - why Relate and which storage mode (single file `packet.rl`, committed);
   - checks table, graph model, glossary (GPA = power of attorney, encumbrance
     certificate, survey number, khata);
   - limits; AI-use disclosure (built with Claude Code); prior work (none; started Dec 8).
7. [x] **Repo**: public, GitHub topics `relate` and `relate-neo4j-hackathon`, MIT licence.
8. **2-minute video** + Devpost text.

## Not in scope
Pulling government records, legal opinions, reading scanned or regional-language
documents, payments, accounts.
