# Plot Twist

**Before you pay for land, Plot Twist checks the seller's paperwork link by link and
shows exactly which document breaks the chain.**

**Live demo:** https://caroldsillva.github.io/plottwist/web/ (runs in your browser, nothing uploaded)

> **All sample data is fictional.** Every place, person and parcel number in this
> repo is made up. **Plot Twist is not legal advice.** It only checks the papers it is
> given, with fixed rules. A property lawyer should review any land purchase.

Built for the Relate by Neo4j Hackathon. Plot Twist loads a packet of property
documents into a single [Relate](https://github.com/relatedb/relate) graph file, runs
checks written in Cypher, and returns a verdict. Every problem comes with the chain of
steps that shows it and the pages it came from.

```
Packet: Vacant lot, Pine Hollow County: the seller died years ago (fictional)
Verdict: STOP   (1 finding)

1. [HIGH] R8: Harold W. Ames is named as the seller of APN 104-221-017, Pine Hollow County,
   but Harold W. Ames died on 2021-08-14.
     - Harold W. Ames died (2021-08-14)
     - The sale you are checking names Harold W. Ames as the seller
     - A dead person cannot sign: someone may be pretending to be the owner
     Source pages: p003, p004
     Ask the seller: Ask to meet the seller with photo ID, and check the death record and
     who now holds the estate.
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

Pick a sample packet and press **Run checks**. Then change Lakshmamma's date of death:
move it after 2018 and check R3 goes away, or clear it and get "can't check". Everything
runs in your browser on Relate's WebAssembly build. Nothing is uploaded.

**On the command line** (Python 3.10 or newer):

```
pip install -e .
plottwist check packets/us-impersonated-seller                  # verdict STOP (R8)
plottwist report packets/us-impersonated-seller -o report.html  # one-file report you can open offline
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
| `in-heir-missing` | An owner dies; one of three heirs never signs, yet the plot is sold. | STOP: R7 |
| `in-oversold-split` | A 12,000 sq ft parcel is split into plots totalling 16,000 sq ft. | STOP: R4 |
| `ke-double-sale` | The same title is transferred to two different buyers. | STOP: R2 |
| `ke-unpaid-loan` | A charged parcel is sold with no discharge of the charge. | ASK YOUR LAWYER: R5 |
| `in-village` | A whole fictional village (`scripts/make_village.py --seed 7`): 200+ documents, spelling variants, look-alike names, and five problems planted at random plots. | STOP |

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
| R5 | A mortgage with no discharge before a later sale |
| R6 | Spelling variants of a name and a survey number that reveal a possible double sale (Relate full-text fuzzy search) |
| R7 | A legal heir of a dead owner never signed, and the land was later sold |
| R8 | The seller (or a past transfer) is in the name of someone already dead: seller impersonation |

**Verdicts:** any HIGH finding gives **STOP**. A MEDIUM finding gives **ASK YOUR LAWYER**.
A "can't check" gives **INCOMPLETE**. Otherwise the verdict is **NO PROBLEMS FOUND**.

## Why Relate

- **One file per case.** A packet becomes one `packet.rl` file that holds the documents,
  the graph, and a record of every check run:
  `(:Run)-[:RAISED]->(:Flag)-[:EVIDENCED_BY]->(:SourcePage)`. A buyer can hand that one
  file to their lawyer. The sample `.rl` files are committed in `packets/`.
- **Embedded, nothing to run.** The CLI uses the `relate-db` Python package, and the
  browser demo uses `@relate/relate-wasm` (both 1.5.0). There's no server and no account.
- **The same Cypher everywhere.** The browser runs the exact same `.cypher` files as the
  CLI. [tests/test_web_parity.py](tests/test_web_parity.py) checks that both give
  identical findings for every packet.
- **Graph features do the work.** Variable-length paths follow plots back to their
  parent parcel (`SUBDIVIDED_INTO*0..`). Full-text fuzzy search finds "Lakshmama" when
  the deed says "Lakshmamma". A read-only connection lets an AI assistant look but not
  touch.

## Graph model

```
(:Party)-[:GRANTOR]->(:Deed)-[:GRANTEE]->(:Party)
(:Deed)-[:CONVEYS]->(:Parcel)              (:Parcel)-[:SUBDIVIDED_INTO]->(:Parcel)
(:Deed)-[:EXECUTED_UNDER]->(:Deed {type:'GPA'})
(:Deed)-[:REVOKES|DISCHARGES]->(:Deed)
(:Party)-[:DIED_ON]->(:Event)              (:Party)-[:HEIR_OF]->(:Party)
(:Offer)-[:SELLER]->(:Party)               (:Offer)-[:OF]->(:Parcel)
every fact -[:CITED_IN]->(:SourcePage)
```

A packet is a folder with `facts.json` (the facts, each pointing to a page) and
`pages/*.md` (the documents). `plottwist load` checks the references and builds
`packet.rl`.

## Glossary

- **Survey number:** the government's ID for a piece of land, such as "Survey No. 47/2".
- **GPA (General Power of Attorney):** a document that lets someone act for the owner,
  including selling. It ends when the owner dies or cancels it.
- **Encumbrance certificate:** a government record of loans and sales registered on a
  piece of land. A mortgage that is never discharged shows up as an encumbrance.
- **Khata:** the local council's record of who pays property tax on the land. It is
  often confused with ownership.
- **Legal heir:** a family member who inherits when the owner dies. All heirs usually
  need to sign before the land can be sold.

## Limits

- **Sample data only.** All packets are fictional and the facts are typed in by hand.
  Plot Twist doesn't read scans, handwriting or regional languages yet.
- **It checks only the papers it's given.** It doesn't pull government records, so a
  missing document can hide a problem.
- **The rules are simplified.** The heir rule only checks that each heir signed. It
  doesn't work out heirs' shares, and real inheritance law has many more cases.
- **No user interviews yet.** The problem evidence comes from news, forums and court
  reports.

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
