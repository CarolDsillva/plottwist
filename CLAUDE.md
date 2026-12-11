# Plot Twist: notes for Claude Code

## What this is
Entry for the **Relate by Neo4j Hackathon** (Devpost). Deadline: Fri Dec 11, 2026,
6:00 PM PST = **Sat Dec 12, 7:30 AM IST**. Aim to submit by Thu Dec 11, 9 PM IST.

**Pitch:** Before you pay for land, Plot Twist checks the seller's paperwork
link by link and shows exactly which document breaks the chain.

It loads a packet of property documents into a single Relate graph file
(`packet.rl`), runs checks written in Cypher, and returns a verdict. Every
problem is shown as a short chain of steps plus the source pages it came from.

## Hard rules
- **All sample data is fictional** (village, people, survey numbers). Say so in
  every page, the README and the video. Never load real people's documents.
- **No AI in the verdict.** Checks are deterministic Cypher. AI may only
  *propose* facts from document text, and a person confirms them.
- When a needed fact is missing, report "can't check: <fact> missing". Never guess.
- Never say "title is clear". The best verdict is "NO PROBLEMS FOUND".
- Not legal advice: say so in the CLI, report and README.
- Don't calculate heirs' shares (another contest entry, Every Heir, does that).
  We only check "a legal heir never signed".
- Git commits use: `109918630+CarolDsillva@users.noreply.github.com`.
- Pin `relate-db==1.5.0`.

## How to run
```
pip install -e ".[dev]"
pytest -q
plottwist check packets/in-heir-missing          # STOP (R7), the default demo case (India first)
plottwist check packets/us-impersonated-seller   # STOP (R8)
plottwist history packets/<case>                 # every run stored in packet.rl (append-only)
plottwist check packets/us-clean                 # NO PROBLEMS FOUND
plottwist check packets/in-village               # STOP: the five planted problems + 'same person?' questions
plottwist answer packets/<case> <id> <id> same|different   # record SAME_AS / NOT_SAME, re-check
plottwist report packets/us-impersonated-seller -o report.html
python scripts/make_samples.py                   # rebuild the 7 small cases
python scripts/make_village.py --seed 7          # rebuild the village (+ planted.json, tests only)
python scripts/make_real_cases.py                # 10 cases following published judgments (names and details changed)
python scripts/report_real_cases.py              # docs/REAL_CASES.md
python scripts/run_holdout.py                    # frozen rules on packets/holdout -> docs/HOLDOUT.md
```

## Frozen rules (since Dec 11, 2026)
Rules v1.1.0 are frozen (v1.0.0 on Dec 11 scored 15/15 on the hold-out at first sight; v1.1.0 added plot scope + R6 ask-once after the live-site review): `plottwist/rules/FROZEN.txt` holds the SHA-256 of `rules/*.cypher` + `checks.py`,
and `tests/test_frozen_rules.py` fails on any change. **Do not edit a rule or `checks.py`.** The hold-out
cases (`packets/holdout/`) and their `answers.json` were written after the freeze; misses stay in
`docs/HOLDOUT.md` as known limits. Real-case packets (`packets/real_cases/`) carry the banner
"Based on a published case. Names and details changed." and never a real person's name.

## Layout
- `plottwist/schema.py`: packet shape (pydantic) + reference checks
- `plottwist/loader.py`: facts.json -> packet.rl (MERGE-free, rebuilds the file)
- `plottwist/rules/*.cypher`: one check per file; each returns
  `rule, severity, summary, steps, pages, deeds, nodes, missing, question` (`deeds` = documents the
  report timeline marks; `nodes` = graph nodes the demo lights up; `missing` = `[{from, to, label}]`
  links that should exist but don't, drawn dashed red; `to: null` means nothing to point at)
- `plottwist/queries/chain.cypher`: every document in date order (for drawing; decides nothing)
- `plottwist/queries/graph.cypher`: every node and relationship (draws the demo graph; decides nothing)
- `plottwist/queries/coverage.cypher`: what the papers cover (supplied / partial / not_supplied / unverified /
  not_needed per area). Shown in CLI, case screen, reports, demo. Decides nothing, never changes the verdict.
- `plottwist/templates/chain.js`: draws the chain; inlined in the report, imported by the demo
- `plottwist/matching.py`: same-person suggestions (MAYBE_SAME edges). Name must be alike AND a
  region clue or shared plot must agree; a conflicting clue (other father, Jr vs Sr) rules it out.
  R1 accepts a SAME_AS chain plus one MAYBE_SAME hop; R2 only SAME_AS (any chain). Pairs linked by a SAME_AS chain are not asked again. Ported 1:1 in `web/engine.js`.
- `plottwist/checks.py`: runs the matcher, then the rules, verdict, appends `(:Run {seq})-[:RAISED]->(:Flag)-[:EVIDENCED_BY]->(:SourcePage)` and
  `(:Flag)-[:POINTS_AT]->(:Deed)` into the file
- `plottwist/report.py` + `templates/report.{html,css}`: one-file HTML report
- `plottwist/cli.py`: `plottwist load | check | report | mcp`
- `plottwist/mcp_server.py`: MCP server (official `mcp` SDK, FastMCP, stdio). Tools: list_packets,
  check_packet, read_page, query_graph (read-only connection), plus start_draft / propose_facts / show_draft.
- `plottwist/drafts.py`: draft cases an assistant proposes from documents, written to `drafts/` (gitignored).
  Proposed facts sit in `proposals`, never in `facts`; nothing checks them. `web/views/proposals.js` imports a draft,
  shows Accept/Reject per fact, and shows CONFIRM FACTS FIRST (display only) until none are waiting. Builds graphs in a temp dir,
  never writes to `packets/`. Setup + example questions: `mcp/README.md`
- `docs/samples/*-report.html`: reports for some sample packets
- `docs/img/*.png`: README screenshots (demo step 8, a finding, the village graph), taken from the local site
- `.github/workflows/tests.yml`: pytest on every push (Node included, so the parity tests run)
- `regions/{us,in,ke}.json`: region packs. ALL local words, parcel-label formats, area units and
  name clues live here; rules use neutral terms (owner, parcel_id, POA, Lien, heir). Test enforces it.
- `scripts/casekit.py` (writes cases + pages with the banner), `make_samples.py`, `make_village.py`
- `web/`: the browser app, no install. Hash routes: `#/` landing page (how Relate is used, live hero graph),
  `#/demo/<step>` guided demo on `in-heir-missing` (DEMO_CASE in views/demo.js) (replays the recorded queries on the live graph;
  steps move only on Next/Back/arrow keys, the screen never scrolls), `#/cases` (region picker, samples,
  village, new case, saved cases, import), `#/case/<id>[/finding/<n>|/plot/<id>|/person/<id>]`, `#/report/<id>`.
  `app.js` (state, router, commit = validate -> re-check in worker -> save, `traceCase`),
  `views/{landing,demo,home,case,forms,report,wizard,info}.js`. More routes: `#/new[/<id>/<step>]` (4-step wizard:
  property, ownership history, evidence, review), `#/how`, `#/help`, `#/tech` (every query of the open case, timed).
  Case tabs: `#/case/<id>/{history,findings,evidence,graph}` (Overview is the default). "Technical mode" in the header
  (localStorage `plottwist-tech`) opens Cypher/details everywhere. UI-only text per rule (`WHY` in ui.js) never decides anything. `checkOpen(..., trace=true)` also returns every query run
  (`{load, match, rules}`); `parity.mjs --trace` exposes it to the tests. Dark theme; the report stays light for print.
  `store.js` (case JSON in OPFS, localStorage fallback), `ui.js` (DOM helpers, region words),
  `graph.js` (Cytoscape, vendored MIT), `worker.js` (relate-wasm; keeps the last graph open for search),
  `engine.js` = loader + matcher + validateCase + search, ported 1:1 from Python. Same rule files.
  Serve the repo root (`python -m http.server`) and open `/web/`. `tests/test_web_parity.py` needs Node.
- `packets/index.json`: the home screen's list, written by the case scripts (a test checks it).
- `packets/<name>/facts.json` + `pages/*.md`
- `tests/test_packets.py`; `tests/test_edge_cases.py` (missing heir, partial history, legit transfer after death,
  two-level subdivision, missing dates/areas/pages, run history)

## Graph model
`(:Party)-[:GRANTOR]->(:Deed)-[:GRANTEE]->(:Party)`,
`(:Deed)-[:CONVEYS]->(:Parcel)`, `(:Deed)-[:EXECUTED_UNDER]->(:Deed {type:'GPA'})`,
`(:Deed)-[:REVOKES|DISCHARGES]->(:Deed)`, `(:Party)-[:DIED_ON]->(:Event)`,
`(:Party)-[:HEIR_OF]->(:Party)`, `(:Parcel)-[:SUBDIVIDED_INTO]->(:Parcel)`,
every fact `-[:CITED_IN]->(:SourcePage)`, `(:Offer)-[:SELLER]->(:Party)`.

## Checks
| ID | Meaning | Status |
|----|---------|--------|
| R0 | Can't check: a deed date or a date of death is missing | done |
| R1 | Seller never owned it (ignores the oldest deed, the starting document) | done |
| R2 | Same owner sold same land twice | done |
| R3 | Power of attorney used after the owner died or cancelled it | done |
| R4 | More land sold than exists (adds up plots carved from a parcel) | done |
| R5 | Mortgage with no discharge before a later sale | done |
| R6 | Possible same person: the matcher (`plottwist/matching.py`, full-text fuzzy + region clues + shared plot) suggests a MAYBE_SAME edge with reasons; the user answers SAME_AS / NOT_SAME | done |
| R7 | A legal heir never signed (only once the land moved on after the death) | done |
| R8 | A transfer or the offer is in the name of someone already dead (seller impersonation) | done |

## Relate notes (learned the hard way)
- `''` escaping inside strings fails; use double-quoted strings.
- A Python field named `date` shadows `datetime.date`; the schema uses `dt.date`.
- Full-text fuzzy: `SEARCH n IN (FULLTEXT INDEX party_name FOR 'Lakshmamma~' LIMIT 5) SCORE AS score`.
- `date(null)` returns null, so missing dates load fine.
- Browser build: `npm install @relate/relate-wasm` (1.5.0). It opens only
  `:memory:` or `opfs://`, inside a dedicated worker; load facts from JSON there.
- relate-wasm 1.5.0 supports full-text fuzzy SEARCH, `*0..` paths and `date()`: same Cypher as Python.
- Keep JS-side logic in `web/engine.js` (no DOM) so the Node parity test covers it.
- `relate-db` 1.5.0 has no CLI and no built-in MCP server; ours is in Python.
- `relate.connect(path, read_only=True)` makes the engine refuse writes; `statement_timeout` caps a query.
- `with relate.connect(...) as db:` closes the connection (needed on Windows before deleting temp files).
- The demo fetches rules/packets with `cache: "no-cache"`; a stale cached rule gave a wrong verdict once.

See `PLAN.md` for the remaining work and `docs/RESEARCH.md` for evidence and competitors.
