# Plot Twist

Before you pay for land that only exists on paper: Plot Twist checks the seller's paper trail for the problems a register can't catch for you.

[![tests](https://github.com/CarolDsillva/plottwist/actions/workflows/tests.yml/badge.svg)](https://github.com/CarolDsillva/plottwist/actions/workflows/tests.yml)

[![Plot Twist: find the broken link before you pay for land. The live graph highlights an heir who never signed.](docs/img/hero.png)](https://caroldsillva.github.io/plottwist/)

**Find the broken link before you pay for land.** Most checks read what is in a seller's papers.
Plot Twist also finds what should be there and isn't: the heir who never signed, the loan never
repaid, the seller nothing ever gave the land to. It rebuilds the ownership history as a graph in
Relate, and deterministic Cypher checks look for the missing link, drawn dashed red, along with
the documents and source pages behind it.

**One set of rules, three legal systems.** The rules only use neutral words (owner, parcel, loan,
heir). A US *deed of trust*, an Indian *mortgage* and a Kenyan *charge* are all a `Lien` to them,
and the same nine Cypher files catch problems in fictional US, Indian and Kenyan cases.
See [Regions](#regions).

**Live demo:** https://caroldsillva.github.io/plottwist/ (runs in your browser, nothing to install, nothing uploaded)

## Why this matters

Land fraud does not need a forged registry. It only needs a buyer who trusts the papers. In
June 2026 the FBI warned that criminals are impersonating the owners of vacant land to sell it
without them knowing ([IC3 alert I-061626-PSA](https://www.ic3.gov/PSA/2026/PSA260616)). And
across most of the world there is no complete register to check against: a 2026 report led by
the UN's Food and Agriculture Organization found that rights to only about 35% of the world's
land are formally documented
([FAO](https://www.fao.org/newsroom/detail/global-report-highlights-slow-progress-in-expanding-secure-land-tenure/en)).
Where the register can't answer for you, the seller's own papers are all a buyer has.

## Real cases

Ten cases follow the order of events in published court judgments (Indian Kanoon, the Supreme
Court of India) and US Justice Department releases: a power of attorney used after the owner
died or after it was cancelled, the same land sold twice, heirs left out of a sale, a sale with
a mortgage still unpaid, parts of one survey number sold beyond what was left, and owners
impersonated. Names, plot numbers and exact dates are changed; only the order of events and
the gaps between them are kept. Each folder in [packets/real_cases/](packets/real_cases/) has a
`source.md` with the link, court or agency and year. The expected check fired on all ten:
[docs/REAL_CASES.md](docs/REAL_CASES.md). They are also in the browser demo, under
**My investigations → Real cases**.

## How we tested

- **Rules frozen first.** `scripts/freeze_rules.py` hashes every `plottwist/rules/*.cypher` file
  plus `plottwist/checks.py` into [plottwist/rules/FROZEN.txt](plottwist/rules/FROZEN.txt):
  first rules v1.0.0 (SHA-256 `cf6d1b45…e86da761`), now rules v1.1.0
  (SHA-256 `bfbfbebb1ebc94b0cb86c45525b363627317a63ab06efa8cf169e873f91ee934`).
  A test fails if any of those files changes.
- **Hold-out cases written after the freeze.** 15 new cases in
  [packets/holdout/](packets/holdout/), across all three region packs, with every problem type,
  4 clean cases and 2 look-alikes (similar names who are different people; a loan that was
  repaid). Their expected answers ([answers.json](packets/holdout/answers.json)) were committed
  before any check ran on them.
- **Result** ([docs/HOLDOUT.md](docs/HOLDOUT.md), `python scripts/run_holdout.py`): on first
  sight, rules v1.0.0 matched **15 of 15** cases; 9 of 9 problem cases caught, 6 of 6 clean or
  look-alike cases passed, 0 false alarms, 0 missed problems. After a review of the live site we
  changed the rules (the verdict now covers only the plot being checked; each same-person question
  is asked once) and re-froze them as v1.1.0. Re-run on the same, unedited cases: 15 of 15 again,
  but by then the cases were known, so the first-sight run is the one that counts.
- **Read this with care.** The hold-out data is fictional and we wrote it ourselves, after the
  freeze but knowing how the rules work, so it shows the rules do what they claim on unseen
  cases, not how they would do on real packets. A known limit found while building the first
  sample: the "heir never signed" check follows sales of the exact plot the owner held, not of
  plots later split from it.

## Similar projects

Other entries in this contest touch the same area:

- **Every Heir** works out heirs' shares of inherited land. Plot Twist doesn't calculate shares;
  it only checks whether every heir signed.
- **Heir Line** also deals with inheritance. Plot Twist's heir check is one of nine checks on a
  whole seller's bundle of papers.
- **Vestigium** checks registered US home and car sale chains with Cypher rules on real NYC
  deeds. Plot Twist checks a seller's bundle of papers where no trusted register exists, and
  covers heirs who never signed and split plots sold for more land than exists.

## Use case

Before paying for land, a buyer gets a pile of papers from the seller: sale deeds, partition deeds,
death records, heir lists, powers of attorney, mortgages. Fraud and disputes hide *between* those
papers, for example a sale signed after the owner died, an heir who never agreed, or a plot sold
twice. Plot Twist checks the links between them. The relationships that matter are who transferred
which parcel to whom and when (`GRANTOR`, `GRANTEE`, `CONVEYS`), who died and who inherits
(`DIED_ON`, `HEIR_OF`), which document was signed using which power of attorney (`EXECUTED_UNDER`),
which loan was paid off (`RELEASES`), and which plot was split from which (`SUBDIVIDED_INTO`).
More in [The problem](#the-problem).

## How it uses Relate

Storage mode: single file (.rl). The browser demo loads the same data in memory.

- **Mode: single file.** Each case is one `packet.rl` file (`relate-db` 1.5.0, Python). The live
  web demo also runs Relate **in memory** (`@relate/relate-wasm` 1.5.0 in a Web Worker) on the
  same Cypher files, and a test checks that both give the same findings.
- **Why this mode:** a case is naturally one bundle that a buyer can hand to their lawyer, so one
  file holds the documents, the graph and an append-only history of every check
  (`(:Run)-[:RAISED]->(:Flag)-[:EVIDENCED_BY]->(:SourcePage)`). It is embedded, so there is no
  server and no account, and judges can open the committed files directly. The browser uses in-memory
  mode because relate-wasm runs in a worker and each edit rebuilds the graph from the case, so stale
  data can never stay behind.
- **What the graph models:** people (`Party`), documents (`Deed`), land (`Parcel`, split into
  sub-plots), deaths (`Event`), the sale being checked (`Offer`), and the source page every fact
  came from (`SourcePage`, through `CITED_IN`). Nine checks written in Cypher (R0 to R8) walk short
  paths and report the link that should exist but doesn't. More in
  [Architecture](#architecture), [How Relate is used, on one case](#how-relate-is-used-on-one-case)
  and [Graph model](#graph-model).

## Setup and run

You need Python 3.10 or newer. Node 18 or newer is only needed for the browser parity tests.

```
git clone https://github.com/CarolDsillva/plottwist.git
cd plottwist
pip install -e ".[dev]"
plottwist check packets/in-heir-missing      # first result: STOP (R7), an heir never signed
plottwist check packets/in-heir-and-split    # STOP: an heir never signed (R7) and more land sold than exists (R4)
plottwist history packets/in-heir-missing    # every run stored in packet.rl
pytest -q                                    # 241 tests
python scripts/run_holdout.py                # frozen rules on the 15 hold-out cases
```

To use the browser app, run `python -m http.server 8000` and open http://localhost:8000/web/, or
use the live demo. More in [Try it](#try-it).

## Where the data lives

The persistent Relate stores are committed in this repo:
`packets/<case>/packet.rl`, one per sample case (9 in all), for example
[packets/in-heir-missing/packet.rl](packets/in-heir-missing/packet.rl) and the 791-node village
[packets/in-village/packet.rl](packets/in-village/packet.rl). The facts each one is built from are
in `packets/<case>/facts.json`, and the source pages are in `pages/*.md`. All of it is fictional. More in
[Where the persistent Relate store is](#where-the-persistent-relate-store-is).

### For judges: a 2-minute path

1. **Open the live demo** and press **Watch the product demo**. Nine steps on one fictional Indian
   case: Relate builds the graph in your browser, the same-person matcher runs, the 9 Cypher checks
   run, and the broken link lights up (an heir who never signed). Each step shows the exact Cypher.
2. **Open the full case** from the last step. The tabs are Overview, Ownership history, Findings,
   Evidence, Graph and Report. Each finding answers *What happened? Why does it matter? What evidence
   supports this? What should I investigate next?* Switch on **Technical mode** in the header to see
   the Cypher, the graph nodes and the query timings everywhere.
3. **See it at scale:** on the landing page, **Open the village graph**. A fictional village with
   205 documents and 214 people becomes about 790 nodes and 1,000 relationships in Relate; the same
   checks find the five planted problems among the honest sales.
4. **Try your own:** **Start a property check** walks through four steps (property, ownership
   history, evidence, review and run). Change a date or a signature and the verdict changes.

Prefer the command line? `pip install -e .` then `plottwist check packets/in-heir-missing`
(see [Try it](#try-it)).

| The demo shows each Cypher check as it runs | A finding lights up its path in the graph |
|---|---|
| ![Demo step 8: the R7 check and the broken link in the graph](docs/img/demo-8.png) | ![A finding card with the heir who never signed, and its path lit up in the graph](docs/img/finding.png) |

![The fictional village in Relate: 791 nodes, 1,009 relationships, 14 findings](docs/img/village.png)

### Who uses it, and how long it takes

A buyer about to pay for land, or the lawyer or agent helping them. They type in the facts from the
copies the seller hands over: who transferred the land to whom, when, deaths, heirs, powers of
attorney and loans. Or an AI assistant reads the pages and proposes the facts, and they accept or
reject each one. Measured on the 9-page sample `in-oversold-split`: **8 minutes by hand, 50 seconds
through Claude Desktop** (pages to draft, then review and accept), and both gave the same verdict
(STOP, R4). The 6-page `in-heir-missing` sample took under 40 seconds the same way.
After that, every change is checked again in under a second, and the result is a short list of
questions to put to the seller before any money moves.

**What a buyer said.** We showed the demo and the samples (fictional only) to one buyer in Bengaluru.
When he checked a plot, collecting papers from the seller and having a lawyer verify the ownership
history took 1 to 2 weeks. He said the missing heir in the demo is "something I might not have
noticed just by looking at individual sale deeds", and that he trusts it *more* because no AI decides
the result and it says "can't check" instead of guessing. He would still want a lawyer to verify it.
What would stop him: typing everything in himself (he'd rather upload the papers and have a lawyer
or trained person enter and verify them), how accurate the result is, and where his documents are kept.

> "I'd rather find out that something is wrong with the land before paying an advance than discover
> it after buying it." (Tanish Raj, 23, Bengaluru; quoted with permission)

How Plot Twist answers his concerns today: an assistant proposes the facts and a person accepts each
one, so entry isn't all typing (see the timings above). Cases stay in the browser or a local file,
and nothing is uploaded. The best verdict is "NO PROBLEMS FOUND" next to a list of what the papers
don't cover, never "title is clear". The rest is still open: one conversation is not a study, and
a lawyer-led entry workflow is the next step (see "From this prototype to real use").

> **All sample data is fictional.** Every place, person and parcel number in this
> repo is made up. **Plot Twist is not legal advice.** It only checks the papers it is
> given, with fixed rules. A property lawyer should review any land purchase.

## What goes in, and what doesn't

| | |
|---|---|
| Enter the facts from the papers (people, parcels, documents, deaths, heirs), each pointing at its source page | **Supported** (browser forms) |
| Import or export a case as JSON (`facts.json`) | **Supported** (browser, CLI, MCP) |
| Check every link and list what the papers leave out | **Supported** (9 Cypher checks + a coverage report) |
| Upload scans or PDFs and read them automatically | **Not supported.** A person reads the papers and enters the facts |
| Apply each country's property law | **Not supported.** Region packs change words, parcel formats and name clues; the checks are the same everywhere |

Built for the Relate by Neo4j Hackathon. Plot Twist loads a packet of property
facts into a single [Relate](https://github.com/relatedb/relate) graph file, runs
checks written in Cypher, and returns a verdict. Every problem comes with the chain of
steps that shows it and the pages it came from.

```
Packet: Survey 47/2, Doddahalli: a legal heir never signed (fictional)
Region: India (Karnataka-style example) (local words come from regions/*.json; the rules are the same everywhere)
Verdict: STOP   (1 finding)

1. [HIGH] R7: Kavya is a legal heir of Ramaiah (died 2016-02-02), but never signed away their share of Survey No. 47/2, Doddahalli.
     - Ramaiah owned Survey No. 47/2, Doddahalli
     - Ramaiah died (2016-02-02)
     - Kavya became a legal heir
     - No document signed by Kavya
     Source pages: p003, p004
     Ask the seller: Ask for a release or transfer signed by Kavya.

What the papers cover (the checks can only see what is entered):
  Supplied      The sale being checked: Prakash is selling Survey No. 47/2, Doddahalli.
  Not verified  Ownership history: 2 transfer documents, dated 1994-05-01 to 2019-03-11. Nothing older was supplied, so ownership before the first one is not checked.
                Ask for: Ask for older documents that show how the first owner here got the land.
  Supplied      Death records: 1 death record.
  Not verified  Heirs: 2 heirs entered. Plot Twist checks that each one signed, but it cannot tell whether the list names every heir.
                Ask for: Ask for the official list of legal heirs of each owner who died.
  Not supplied  Loans on the land: No loan records supplied. That does not mean there are no loans: Plot Twist can't see a loan that isn't entered.
                Ask for: Ask for an official search of loans registered on the land.
  Supplied      Dates and areas: Every document has a date, and every divided parcel has an area.
  Supplied      Source pages: Every fact points at the page it came from.

Saved as run 1 in packet.rl (see every run: plottwist history <packet>).
Plot Twist checks facts typed in from the papers (or imported as JSON); it does not read scans or PDFs.
Sample data is fictional. This is not legal advice.
```

## The problem

In India, the paperwork is the proof of ownership. A buyer, or their lawyer, has to
trace about 30 years of deeds and spot any broken link
([SCC Online](https://www.scconline.com/blog/post/2026/07/14/legal-vetting-property-transactions-india-analysis/)).
A full search takes 2 to 4 weeks (IndiaLaw LLP) and costs about Rs 5,000 to 25,000 or
more in lawyer fees (NoBroker forum). Things go wrong anyway:

- **The same land sold many times.** In five Bengaluru North gram panchayats, plots were
  sold to several buyers each: 6,510 complaints, about Rs 400 crore
  ([The News Minute](https://www.thenewsminute.com/article/karnataka-builders-politicians-and-officers-sell-same-plots-several-people-rs-400-crore-scam)).
- **Small spelling differences hide it.** A Bengaluru flat was sold to several buyers
  because small differences in the records let separate registrations through
  ([Realty Today](https://www.therealtytoday.com/news/trending/multiple-sales-one-flat-bengaluru-case-highlights-failure-of-property-verification/)).
- **Power of attorney used after the owner died**, which a Supreme Court case covered
  (reported by Taxmann, Mar 2025), and **heirs left off the deed** who demand money
  years later (LawyersClubIndia 238415, Sep 2025).

Each of these is a broken link between documents, and a graph is a natural way to
follow links.

## Try it

**In your browser, with nothing to install:** open the live demo at
**https://caroldsillva.github.io/plottwist/web/**. To run it locally instead, serve the repo:

```
python -m http.server 8000
# open http://localhost:8000/web/
```

The landing page explains the product and shows a graph that Relate builds in your browser as the
page opens. **Watch the product demo** walks through one fictional Indian case (an owner dies and one
of the two listed heirs never signs, yet the plot is sold). Each step shows what Relate just added to
the live graph and the exact Cypher it ran, ending on the broken link and the verdict. Move with Next
and Back or the arrow keys; **Play** advances on its own, and **Skip to findings** jumps ahead.

**Start a property check** is a four-step guided form:

1. **Property:** the plot number, place and area. Names and number formats follow the region
   (India, United States or Kenya).
2. **Ownership history:** people, documents in date order, deaths, heirs, and the sale you are
   being offered. **Split a plot** records land that was divided, so check R4 can add up the pieces.
3. **Evidence:** the text each fact comes from, with an edit action on every page.
4. **Review and run:** what is entered, what is missing, the coverage of the papers, and the verdict.

Every step is checked before it saves, and you can stop and continue later. **Import a case
(JSON)** is the advanced route.

A case opens in six tabs:

- **Overview:** property, region, verdict, the 9 checks and their state, the number of findings,
  and the sections of the papers that need confirmation;
- **Ownership history:** the timeline of documents, with "date unavailable" where a date is missing;
- **Findings:** each finding with its steps, source pages and next questions. Technical details
  (rule, Cypher, nodes, missing links) can be expanded, and "same person?" questions are answered here;
- **Evidence:** cards for people, documents, plots and source pages, each with add, edit and remove;
- **Graph:** the whole case, with zoom, fit, reset, search, show connected and a details panel;
- **Report:** a printable one-file report.

**My investigations** lists your saved cases, the region's sample cases and the village. You can
also export any case as JSON. The **Technical view** lists every query Relate ran for the open case,
timed, plus how to reach the same graph from the CLI and MCP.

Cases are saved in your browser's own storage (OPFS), so a refresh doesn't lose them.
Everything runs on Relate's WebAssembly build. Nothing is uploaded.

**On the command line** (Python 3.10 or newer):

```
pip install -e .
plottwist check packets/in-heir-missing                         # verdict STOP (R7)
plottwist check packets/us-impersonated-seller                  # verdict STOP (R8)
plottwist history packets/in-heir-missing                       # every check run stored in packet.rl
plottwist report packets/in-heir-missing -o report.html         # one-file report you can open offline
```

Ready-made reports are in [docs/samples/](docs/samples/).

The report and the demo both draw **the chain of documents**: every deed and death in date
order, with the documents a finding points at marked in red (serious) or amber (ask a lawyer).

**From an AI assistant (MCP).** `plottwist mcp` lets Claude Desktop or Claude Code run the
checks and query the graph read-only. The assistant can explain the findings but can't
change them. Setup and example questions are in [mcp/README.md](mcp/README.md).

## The sample packets (all fictional)

| Packet | Story | Verdict |
|---|---|---|
| `us-impersonated-seller` | Vacant lot; its owner died in 2021. Someone using his name offers to sell it. | STOP: R8 |
| `us-poa-after-death` | Her son sells the lot with her power of attorney after she died (a different owner, Margaret A. Ellis). | STOP: R3 |
| `us-clean` | A simple chain with a loan taken and repaid. | NO PROBLEMS FOUND |
| `in-heir-missing` | An owner dies; one of his two heirs never signs, yet the plot is sold. (The guided demo.) | STOP: R7 |
| `in-oversold-split` | A 12,000 sq ft parcel is split into plots totalling 16,000 sq ft. | STOP: R4 |
| `ke-double-sale` | The same title is transferred to two different buyers. | STOP: R2 |
| `ke-unpaid-loan` | A charged parcel is sold with no discharge of the charge. | ASK YOUR LAWYER: R5 |
| `in-village` | A whole fictional village (`scripts/make_village.py --seed 7`): 200+ documents, spelling variants, look-alike names, and five problems planted at random plots. The plot offered (Survey No. 118/1) is not one of them: its own chain only raises a same-person question, and the five problems are listed under "Elsewhere in these records". | ASK YOUR LAWYER |

All sample packets are rebuilt by `python scripts/make_samples.py` and `python scripts/make_village.py`.

The best possible verdict is **NO PROBLEMS FOUND**. That only means these checks found
nothing in these papers. Plot Twist never says the land is safe to buy.

## The checks

Each check is a single Cypher file in [plottwist/rules/](plottwist/rules/). No AI is
involved in any verdict. If a fact a check needs is missing, Plot Twist says
**"can't check"** instead of guessing.

| ID | What it finds |
|----|---------------|
| R0 | Can't check: a deed date or a date of death is missing |
| R1 | Seller never owned it: no earlier document gave them the land (getting a whole parcel counts for the plots later cut from it) |
| R2 | The same owner sold the same land twice |
| R3 | Power of attorney used after the owner died or cancelled it |
| R4 | More land sold out of a parcel than it has |
| R5 | A loan secured on the land (mortgage, deed of trust, charge) with no release before a later sale |
| R6 | Two names may be one person. A question for you, never a verdict: see below |
| R7 | A legal heir of a dead owner never signed, and the land was later sold |
| R8 | The seller (or a past transfer) is in the name of someone already dead: seller impersonation |

### "Same person?" questions

Records spell names differently ("Gowramma", "Gauramma"), and different people share names.
Plot Twist suggests that two names are one person only when **the names are alike** (Relate's
full-text fuzzy search finds the candidates) **and** at least one more clue agrees: the same
father's or husband's name (India), the same middle initial (US), a shared surname (Kenya), or
both names on the papers for the same parcel. A clue that disagrees (a different father, Jr
against Sr) rules the match out. Each question lists its reasons. Your answer is stored as a
`SAME_AS` or `NOT_SAME` edge, and the checks run again: confirming a match can reveal a
double sale hidden behind a spelling. Answers chain: if you confirm A is B and B is C, all three count as
one owner. `plottwist answer <case> <id> <id> same|different` does
the same from the command line.

**Verdicts:** any HIGH finding gives **STOP**. A MEDIUM finding gives **ASK YOUR LAWYER**.
A "can't check" gives **INCOMPLETE**. Otherwise the verdict is **NO PROBLEMS FOUND**.

## Architecture

```mermaid
flowchart TB
  subgraph In["What goes in"]
    P["pages/*.md<br/>the documents"]
    F["facts.json<br/>each fact cites a page"]
    AI["AI assistant over MCP<br/>proposes facts only"]
  end
  AI -- "drafts/, waits for a person" --> R{{"Person accepts<br/>or rejects each fact"}}
  R --> F
  P --> F
  F --> L["Loader<br/>loader.py / engine.js"]
  L --> G[("Relate graph<br/>packet.rl or in-memory wasm")]
  M["Matcher<br/>full-text fuzzy + region clues"] -- "MAYBE_SAME edges" --> G
  G --> Q["9 rule files<br/>plottwist/rules/*.cypher"]
  Q --> V["Verdict + findings<br/>steps, pages, missing links"]
  V -- "Run / Flag nodes appended" --> G
  V --> O1["CLI + HTML report"]
  V --> O2["Browser app + graph"]
  V --> O3["MCP tools"]
  RP["Region packs<br/>regions/us, in, ke"] -.-> L
  RP -.-> M
```

- **Two runtimes, one set of rules.** The CLI uses `relate-db` and writes a `packet.rl` file.
  The browser uses `@relate/relate-wasm` in a Web Worker and builds the graph in memory.
  Both run the same `.cypher` files, and a parity test makes sure they agree on every packet.
- **Deterministic verdict.** Only Cypher decides the verdict. The AI path ends at the person
  who accepts or rejects each proposed fact, and nothing proposed is checked until it is accepted.
- **Neutral rules, local words in packs.** Rules say "owner", "parcel" and "POA". Terms like
  "Survey No.", "APN" or "GPA" live in `regions/*.json`, and a test makes sure none of them
  ever appears in a rule file.

| Layer | Python (CLI, MCP) | Browser |
|---|---|---|
| Load facts into the graph | [loader.py](plottwist/loader.py) | [engine.js](web/engine.js) `loadFacts` |
| Same-person suggestions | [matching.py](plottwist/matching.py) `suggest` | [engine.js](web/engine.js) `suggestMatches` |
| Checks | [rules/*.cypher](plottwist/rules) | the same files, fetched at runtime |
| Verdict, run history | [checks.py](plottwist/checks.py) | [engine.js](web/engine.js) `checkOpen`, in [worker.js](web/worker.js) |
| Output | [cli.py](plottwist/cli.py), [report.py](plottwist/report.py), [mcp_server.py](plottwist/mcp_server.py) | [web/views/](web/views) |

## How Relate is used, on one case

This is the default demo case (`in-heir-missing`, fictional) as it sits in Relate. Ramaiah
died in 2016. His son Suresh sold the plot in 2019, but his daughter Kavya, also an heir,
never signed. R7 walks the red path and reports the link that **should** exist but doesn't,
shown dashed:

```mermaid
flowchart TB
  Kalappa((Kalappa)) -- GRANTOR --> PD["Partition deed 1994"]
  PD -- GRANTEE --> Ramaiah((Ramaiah))
  Ramaiah -- DIED_ON --> D{{"Died 2016"}}
  Kavya((Kavya)) -- HEIR_OF --> Ramaiah
  Suresh((Suresh)) -- HEIR_OF --> Ramaiah
  Suresh -- GRANTOR --> SD["Sale deed 2019"]
  SD -- GRANTEE --> Prakash((Prakash))
  PD -- CONVEYS --> L[/"Survey No. 47/2"/]
  SD -- CONVEYS --> L
  O["Sale being checked"] -- SELLER --> Prakash
  O -- OF --> L
  Kavya -. "never signed (R7)" .-> SD
  classDef hit fill:#3a1414,stroke:#ff6b6b,color:#fff
  class Kavya,Ramaiah,D,SD,L hit
  linkStyle 2,3,8,11 stroke:#ff6b6b,stroke-width:2px
```

Every node above also has a `CITED_IN` link to the page it came from, which is how each
finding names its source pages. These links are hidden here to keep the picture clear.

What happens on each check, in Relate:

```mermaid
sequenceDiagram
  participant U as You (CLI or browser)
  participant L as Loader
  participant R as Relate
  participant C as Rules (*.cypher)
  U->>L: facts.json
  L->>R: CREATE parties, deeds, parcels, pages + full-text index
  L->>R: SEARCH ... FULLTEXT INDEX party_name (fuzzy), then MAYBE_SAME
  loop R0 to R8
    C->>R: MATCH paths (SAME_AS*0.., SUBDIVIDED_INTO*0.., HEIR_OF ...)
    R-->>C: rule, steps, pages, nodes, missing links
  end
  C->>R: CREATE (:Run)-[:RAISED]->(:Flag)-[:EVIDENCED_BY]->(:SourcePage)
  R-->>U: verdict, findings, graph to draw
```

The [guided demo](https://caroldsillva.github.io/plottwist/web/#/demo/1) shows the same thing
live: it replays these queries one step at a time on the real graph. Turn on **Technical mode**
in the header to see the Cypher behind every screen, and `#/tech` lists every query with its
timing.

## Why Relate

- **One file per case.** A packet becomes one `packet.rl` file that holds the documents,
  the graph, and an append-only record of every check run:
  `(:Run {seq, at, verdict})-[:RAISED]->(:Flag)-[:EVIDENCED_BY]->(:SourcePage)` and
  `(:Flag)-[:POINTS_AT]->(:Deed)`. The graph is rebuilt from `facts.json` on each check;
  earlier runs are carried over. A buyer can hand that one file to their lawyer.
- **Embedded, nothing to run.** The CLI uses the `relate-db` Python package, and the
  browser demo uses `@relate/relate-wasm` (both 1.5.0). There's no server and no account.
- **The same Cypher everywhere.** The browser runs the exact same `.cypher` files as the
  CLI. [tests/test_web_parity.py](tests/test_web_parity.py) checks that both give
  identical findings for every packet.
- **Graph features do the work.** Variable-length paths follow plots back to their
  parent parcel (`SUBDIVIDED_INTO*0..`). Full-text fuzzy search finds "Gauramma" when
  another deed says "Gowramma". A read-only connection lets an AI assistant look but not
  touch.

**One line of R1, and why it wants a graph.** R1 asks: did anything earlier give this land to
the seller? "The seller" may be several names a person confirmed are the same (any chain of
answers), and "this land" may be a plot split out of a bigger parcel, split again:

```cypher
OPTIONAL MATCH (s)-[:SAME_AS*0..]-(:Party)-[:MAYBE_SAME*0..1]-(who:Party)
               <-[:GRANTEE]-(acq:Deed)-[:CONVEYS]->(:Parcel)-[:SUBDIVIDED_INTO*0..]->(c)
```

That is one pattern with two paths of any length. In SQL tables it needs two recursive queries
(one walks the same-person answers, one walks the splits) joined through the deed and party
tables. Every check is like this: a short path whose missing step is the finding. R7 (the
heir who never signed) is 28 lines: [R7_heir_not_signed.cypher](plottwist/rules/R7_heir_not_signed.cypher).

## Where the persistent Relate store is

The committed sample stores are `packets/<case>/packet.rl` (for example
[packets/in-heir-missing/packet.rl](packets/in-heir-missing/packet.rl)). To inspect one:

```
plottwist check packets/in-heir-missing      # rebuilds the graph, appends run N
plottwist history packets/in-heir-missing    # every run stored in packet.rl
python -c "import relate; db = relate.connect('packets/in-heir-missing/packet.rl', read_only=True); print(list(db.execute('MATCH (r:Run)-[:RAISED]->(f:Flag) RETURN r.seq, r.verdict, f.rule, f.summary')))"
```

The MCP server's `query_graph` tool runs read-only Cypher against the same files.

**The browser is different on purpose.** relate-wasm runs in memory inside a Web Worker:
each check builds a fresh graph from the case JSON (saved in the browser's OPFS), so an
edit can never leave stale data behind. The browser never writes a `.rl` file. The
persistent store is the CLI's `packet.rl`, and a parity test proves both give the same
findings.

## What the papers cover

A clean result can hide missing papers, so every check also reports coverage
([plottwist/queries/coverage.cypher](plottwist/queries/coverage.cypher), which decides
nothing and never changes the verdict). Each area is **Supplied**, **Gaps**,
**Not supplied**, **Not verified** or **Not needed**:

- **Ownership history:** always "not verified". Nobody can tell from the papers that
  nothing came before the oldest document.
- **Death records:** "not supplied" if none are entered; the dead-owner checks (R3, R7,
  R8) only see deaths that are entered.
- **Heirs:** "gaps" if an owner died with no heirs entered; otherwise "not verified",
  since R7 checks that each entered heir signed but can't know the list is complete.
- **Loans, dates and areas, source pages.**

The CLI, the case screen and both reports show this list next to the findings.

## Regions

The rules use neutral words only: owner, parcel, power of attorney (`POA`), loan on the land
(`Lien`, ended by a `LienRelease`), heir. Everything local lives in a **region pack** in
[regions/](regions/): what each document is called, how a parcel number is written, the area
unit, the glossary, and which name clues tell people apart.

| Pack | Parcel number | A `Lien` is called | Name clues |
|------|---------------|--------------------|------------|
| `us.json` | APN 104-221-017 | Deed of trust | middle name or initial, suffix (Jr, Sr) |
| `in.json` | Survey No. 47/2 | Mortgage | father's or husband's name (s/o, d/o, w/o) |
| `ke.json` | Mwiti Ridge/1187 | Charge | one or two surnames |

**To add a region,** copy a pack, change its words, and set `region` in a case's
`facts.json`. No rule changes. A test fails if any rule file uses a word from a region pack,
or any name, parcel number or date from the sample data.

## Graph model

```
(:Party)-[:GRANTOR]->(:Deed)-[:GRANTEE]->(:Party)
(:Deed)-[:CONVEYS]->(:Parcel)              (:Parcel)-[:SUBDIVIDED_INTO]->(:Parcel)
(:Deed)-[:EXECUTED_UNDER]->(:Deed {type:'POA'})
(:Deed)-[:REVOKES|RELEASES]->(:Deed)
(:Party)-[:MAYBE_SAME {reasons}]->(:Party)  (suggested; R6 asks you)
(:Party)-[:SAME_AS|NOT_SAME]->(:Party)      (your answer)
(:Party)-[:DIED_ON]->(:Event)              (:Party)-[:HEIR_OF]->(:Party)
(:Offer)-[:SELLER]->(:Party)               (:Offer)-[:OF]->(:Parcel)
every fact -[:CITED_IN]->(:SourcePage)
```

A packet is a folder with `facts.json` (the facts, each pointing to a page) and
`pages/*.md` (the documents). `plottwist load` checks the references and builds
`packet.rl`.

## Glossary

- **Parcel number:** the official ID for a piece of land (an APN in a US county, a survey
  number in India, a title number in Kenya).
- **Power of attorney:** a document that lets someone act for the owner, including selling.
  It ends when the owner dies or cancels it.
- **Loan on the land (lien):** a mortgage, deed of trust or charge. Until it is released,
  the lender has a claim on the land.
- **Heir:** a family member who inherits when the owner dies. All heirs usually need to
  sign before the land can be sold.
- **Seller impersonation:** someone pretends to be the owner, often of vacant land whose
  owner has died or lives far away, and "sells" it.

Each region pack has its own local glossary (khata and encumbrance certificate in India,
escrow and title insurance in the US, and so on).

## Limits

- **Sample data only.** All packets are fictional. Facts are typed in by hand (or
  generated by `scripts/`); Plot Twist doesn't read scans, handwriting or regional
  languages yet.
- **Region packs are examples.** They give each place its words, not its law. The same
  nine checks run everywhere: this is chain-of-title consistency, not legal validation.
- **It can't know what wasn't entered.** An heir left off the list, an older deed, or an
  unrecorded death is invisible to the checks. The coverage report says where the papers
  are thin, and tests in [tests/test_edge_cases.py](tests/test_edge_cases.py) pin down
  how each of those cases behaves.
- **It checks only the papers it's given.** It doesn't pull government records, so a
  missing document can hide a problem.
- **The rules are simplified.** The heir rule only checks that each heir signed. It
  doesn't work out heirs' shares, and real inheritance law has many more cases.
- **No user interviews yet.** The problem evidence comes from news, forums and court
  reports.

## Reading documents with an AI assistant (propose, then confirm)

Typing in the papers is the slow part, so the MCP server can do the reading. Attach the
seller's documents in Claude Desktop and ask it to start a Plot Twist draft: it calls
`start_draft` and `propose_facts`, and each proposed fact keeps the line it came from. Import
the draft in the web app and a banner says how many facts are waiting; **Review proposed
facts** shows each one next to the document's words, with **Accept** and **Reject**. Until
they are dealt with the case says *Confirm facts first*, not a verdict. Accepted facts join
the case and the Cypher checks run again. The assistant never confirms a fact, never decides
who is the same person, and never writes to `packets/`. Setup and details:
[mcp/README.md](mcp/README.md). A test reads the `in-heir-missing` pages this way, accepts
every fact and gets the same verdict as the hand-entered case.

## From this prototype to real use

The checks would not change. What would:

- **Reading in the browser.** The assistant route above needs Claude Desktop. The same
  propose-then-confirm step could run on a photo or PDF uploaded straight into the page.
- **Official records where they exist.** Many land registries publish searchable records
  (encumbrance certificates in India, county recorder indexes in the US). Pulling them in as
  extra source pages would fill the gaps the coverage report lists.
- **Hand-off to a lawyer.** The printable report already lists the questions to ask; an export
  the lawyer can annotate, and the single `packet.rl` file per case, make the hand-off one file.
- **Field testing.** One buyer has tried the demo so far (above). Next: property lawyers on real
  (consented) packets, a workflow where the lawyer or a trained clerk enters and verifies the facts
  while the buyer confirms the plot, and tuning the matcher's clues per region.

## How it was built

- **Prior work:** none. The project started on Dec 8, 2026, during the hackathon.
- **AI use:** the code was written with Claude Code (Anthropic), working from a plan
  that the author reviewed and approved item by item. The finished product uses no AI to
  decide anything.
- **Tests:** `pip install -e ".[dev]"`, then `pytest -q`. The browser parity tests need
  Node.js and are skipped without it.

## Licence

MIT, see [LICENSE](LICENSE). The bundled `web/vendor/relate-wasm/` is
`@relate/relate-wasm` 1.5.0, used unchanged under Apache-2.0 (licence included there).
