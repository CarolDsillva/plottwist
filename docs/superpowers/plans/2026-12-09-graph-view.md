# Graph view Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** The main view of the demo is the Relate graph. Clicking a finding lights up its path in red and draws the missing links as dashed lines.
**Architecture:**
- Each rule returns `nodes` and `missing`, written in Cypher.
- A new `graph.cypher` query returns every node and edge.
- Both engines, Python and JS, return a `graph` field.
- The browser draws the graph with Cytoscape, kept in `web/vendor/`.

**Tech Stack:** Cypher on relate-db / relate-wasm 1.5.0, Cytoscape.js 3.35.0 (MIT), plain ES modules.
**Spec:** docs/superpowers/specs/2026-12-09-graph-view-design.md

## Global Constraints
- The sample data stays fictional and labelled. The footer says this is not legal advice.
- Only the rules decide the verdict and what gets highlighted. JavaScript only draws.
- Python and the browser must give identical `flags` and `graph` (checked by the parity test).
- Pin `relate-db==1.5.0`. Add no build step.

## Review Focus
- A finding with no `nodes` (a rule that failed to run): the panel still shows it and the graph doesn't crash. Covered by the fallback flags, which have `nodes: []`.
- A `missing` link with `to: null` (no discharge, no later sale): draw it to a ghost node instead of dropping it. Checked visually in Task 3.
- A cleared death date: the R0 finding about the death shows the person and the event. Covered by the parity test where the death date is missing.
- Switching packet while a finding is selected: the old highlight must not carry over. Checked visually in Task 3.
- Narrow screens: the findings panel moves below the graph. Checked visually in Task 3.

---

### Task 1: Rules return `nodes` and `missing`, nodes get stable ids, add `graph.cypher`
**Files:**
- `plottwist/rules/R0–R7`
- `plottwist/checks.py`: R6, the fallback flags, de-duplication, and a new `graph()`
- `plottwist/loader.py` and `web/engine.js`: Event nodes get id `death:<party>`, the Offer node gets id `offer`
- new `plottwist/queries/graph.cypher`
- `web/parity.mjs`, `web/worker.js`
- `tests/test_web_parity.py`, `tests/test_packets.py`

**Produces:**
- `check()` returns a new `graph` field: a list of rows, each either `{kind:'node', id, label, name, type, date, survey_no}` or `{kind:'edge', from, to, type}`.
- Each flag gains `nodes: [id]` and `missing: [{from, to|null, label}]`.
- `checkPacket(RelateDb, facts, rules, chainQuery, graphQuery)`.

- [ ] Write the test: every id in a flag's `nodes`, and every non-null `from`/`to` in its `missing`, must be a node id in `graph`. Run it on every packet, and on hosakere with the death date removed. Also assert that every packet with problems has at least one flag with a `missing` entry.
- [ ] Run the test and confirm it fails.
- [ ] Implement it. Use these `missing` labels from the spec:
  - R1: "no document gives it to them"
  - R3: "power ended here"
  - R5: "no discharge document"
  - R7: "never signed"
  - R6: "same person?" and "same land?"
- [ ] Add `js.graph == py.graph` to the parity test. Run `pytest -q`; all tests pass.
- [ ] Run the 3 sample packets and check the verdicts haven't changed, then commit.

### Task 2: Add Cytoscape to `web/vendor/`
**Files:** `web/vendor/cytoscape/{cytoscape.esm.min.mjs, LICENSE, VENDORED.md}`.
- [ ] Copy the file from the npm 3.35.0 package and record the version and source. Commit.

### Task 3: The new demo page
**Files:** `web/index.html`, `web/app.js`, `web/web.css`, and a new `web/graph.js` (it builds the graph elements and their positions, and provides `highlight(cy, flag)` and `clearHighlight(cy)`).

**Layout:** as in the spec diagram: a top bar, the graph on the left with a legend, the findings panel on the right, and a status line.

**Positions:**
- Deeds and events are spread left to right in date order.
- People sit in the top row (y=0). Each person's x is the average x of the deeds they're linked to.
- Land parcels sit in a lower row (y=2).
- The offer sits at the far right.
- Source pages are hidden until the viewer switches them on.

**Behaviour:**
- Clicking a node shows its properties.
- Clicking a finding expands it to show its steps, source pages, the question to ask, and "Cypher for this rule" (the `.cypher` file text, fetched).
- Source pages open in a `<dialog>`.

- [ ] Check in Chrome on all 3 packets: the highlight, the missing links, editing the death date, a narrow screen, and no console errors.
- [ ] Run `pytest -q`, then commit. Update the notes in CLAUDE.md and the README.
