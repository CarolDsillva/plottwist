# Graph view for the browser demo

## Why
The demo is a single column of text. Relate is mentioned only in one link, so a judge
can't tell that a graph database does the work. Carol asked for **the graph itself, with
the broken link highlighted**, as the main thing on the screen.

## Goals
- The packet's graph fills most of the page. It shows the same nodes and edges stored in Relate.
- Clicking a finding fades the rest of the graph and lights up that finding's path in red.
- A link that *should* exist but doesn't (for example, the seller never received the land)
  is drawn as a red dashed "missing" edge.
- The viewer can see that a Cypher query produced the graph and each finding.

## Non-goals
- The one-file HTML report stays as it is (timeline + findings). Cytoscape would add about
  400 KB to every report. *(My call; easy to revisit later.)*
- No new checks, and no change to any verdict.

## Anti-goals
- The drawing must never decide anything. The rules decide what is highlighted;
  the JavaScript only draws what they return.
- No fake "graph" that isn't the real Relate data.

## Approaches considered
- **A. Hand-drawn SVG:** no new library and tidy, but it reads as a diagram, not a live graph.
- **B. Cytoscape.js, vendored (MIT):** a real graph you can drag, with nodes coloured by label
  like Neo4j Browser. **Chosen by Carol.**
- **C. Neo4j NVL:** the closest look, but it's unclear whether its licence allows bundling it,
  and it's heavier.

## Design
**Data from Relate.** A new `plottwist/queries/graph.cypher` returns every node
(`id, label, caption, date`) and every relationship (`from, to, type`). The worker runs it
on the same in-memory graph as the checks. The loader gives `Event` and `Offer` nodes stable
ids (`death:<party>`, `offer`) so they can be referred to. This changes both `loader.py`
and `engine.js`.

**What each finding highlights.** Every rule already returns `deeds`. Each rule gets two more
columns, written in Cypher:
- `nodes`: ids of every node on the finding's path (parties, parcels, death event, deeds).
- `missing`: the links that should exist but don't, as `[{from, to, label}]`. For example:
  - R1: parcel → seller, "no document gives it to them"
  - R5: mortgage → "no discharge"
  - R7: heir → later sale, "never signed"
  - R3: death → power of attorney, "ended here"

  Rules with nothing missing return `[]`. R6 (in Python) does the same. The Python CLI, the
  report and the MCP server just carry the new fields through. The parity test covers them.

**Layout.** Positions are set from the data rather than left to the physics engine:
- deeds and the death sit on a time axis (x = date);
- parties sit in a row above, parcels in a row below, and the offer at the right end.

The user can drag nodes. Source pages are hidden by default, and a toggle shows them.

**Page layout (desktop):**
```
┌ banner: fictional · not legal advice ─────────────────────────────┐
│ Plot Twist   [packet ▾] [death date] [Run]        verdict: STOP   │
├──────────────────────────────────────────┬────────────────────────┤
│                                          │ Findings (click one)   │
│            GRAPH (Cytoscape)             │ ▸ R3 HIGH  POA after…  │
│   parties ─ deeds on a time axis ─ land  │ ▸ R7 HIGH  heir never… │
│   selected finding: red path +           │ ...                    │
│   dashed "missing" edge                  │ ── selected ──         │
│                                          │ steps, pages, ask      │
│ legend: Party Deed Parcel Event Offer    │ ▸ Cypher for this rule │
├──────────────────────────────────────────┴────────────────────────┤
│ "Ran 8 Cypher checks on Relate (WASM) in 41 ms · 37 nodes 52 rels"│
└───────────────────────────────────────────────────────────────────┘
```
- Clicking a node shows its properties.
- Each finding has a "Cypher for this rule" fold that shows the `.cypher` file that produced it.
- Source pages open in a drawer.
- On narrow screens, the findings panel goes below the graph.

**Vendoring.** Add `web/vendor/cytoscape/cytoscape.esm.min.js` (version 3.35.0) with its LICENSE
and a VENDORED.md, the same way relate-wasm is vendored.

## Left to the builder
- Colours, type and spacing. They must stay readable and accessible: findings can be selected
  with the keyboard.
- Exact node positions and how edge labels are styled.

## Checks
- All existing tests pass, and the parity test covers `nodes` and `missing`.
- A new test checks that every id in `nodes` and `missing` exists in the graph query's output.
- Check it visually in Chrome on all three packets. Editing the death date should still make
  R3 disappear, and the graph should update to match.
