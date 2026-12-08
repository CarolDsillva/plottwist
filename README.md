# Plot Twist

**Before you pay for land, Plot Twist checks the seller's paperwork link by link and
shows exactly which document breaks the chain.**

**Live demo:** https://caroldsillva.github.io/plottwist/web/ (runs in your browser, nothing uploaded)

> **All sample data is fictional.** Every village, person and survey number in this
> repo is made up. **Plot Twist is not legal advice.** It only checks the papers it is
> given, with fixed rules. A property lawyer should review any land purchase.

Built for the Relate by Neo4j Hackathon. Plot Twist loads a packet of property
documents into a single [Relate](https://github.com/relatedb/relate) graph file, runs
checks written in Cypher, and returns a verdict. Every problem comes with the chain of
steps that shows it and the pages it came from.

```
Packet: Survey 47/2, Hosakere (fictional)
Verdict: STOP   (4 findings)

1. [HIGH] R3: Suresh sold this land on 2018-07-10 using a power of attorney from
   Lakshmamma, who had died on 2016-02-02. The power ended then, so this sale may be invalid.
2. [HIGH] R6: 'Lakshmama' and 'Lakshmamma' may be the same person, and 'Sy No 47-2,
   Hosakeri' and 'Survey No. 47/2, Hosakere' may be the same land. If so, it was sold
   twice: to Venkatesh on 2014-11-20 and to Prakash on 2018-07-10.
3. [HIGH] R7: Kavya is a legal heir of Lakshmamma (died 2016-02-02), but never signed
   away their share of Survey No. 47/2, Hosakere.
4. [MEDIUM] R5: Survey No. 47/2, Hosakere was mortgaged to Hosakere Co-operative Bank
   (fictional) on 2012-09-15, and no document shows the loan was repaid before the sale
   on 2018-07-10.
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
plottwist check packets/hosakere                      # verdict STOP, 4 findings
plottwist report packets/hosakere -o report.html      # one-file report you can open offline
```

Ready-made reports for all three sample packets are in [docs/samples/](docs/samples/).

The report and the demo both draw **the chain of documents**: every deed and death in date
order, with the documents a finding points at marked in red (serious) or amber (ask a lawyer).
In `hosakere` the 2010 power of attorney, the 2016 death and the 2018 sale light up; change
the death date in the demo and the R3 marks disappear.

**From an AI assistant (MCP).** `plottwist mcp` lets Claude Desktop or Claude Code run the
checks and query the graph read-only. The assistant can explain the findings but can't
change them. Setup and example questions are in [mcp/README.md](mcp/README.md).

## The sample packets (all fictional)

| Packet | Story | Verdict |
|---|---|---|
| `hosakere` | Lakshmamma gives Suresh a power of attorney, takes a loan, and dies. A misspelt "Lakshmama" sells the land to Venkatesh; then Suresh sells it again to Prakash using the dead owner's power of attorney. One heir never signed. | STOP: R3, R5, R6, R7 |
| `split-plot` | Girish splits a 12,000 sq ft parcel into plots totalling 16,000 sq ft, sells one plot twice, and Farhan sells a plot he never got. | STOP: R1, R2, R4 |
| `clean` | A simple chain with nothing wrong. | NO PROBLEMS FOUND |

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
| R7 | A legal heir of a dead owner never signed |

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
