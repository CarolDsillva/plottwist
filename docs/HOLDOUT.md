# Hold-out test

**First sight (rules v1.0.0).** The checks were frozen first (SHA-256 `cf6d1b45587bc2694901a0aca8c8994b1744a3dfec0557f73be53888e86da761`). The 15 cases in `packets/holdout/` and their expected answers (`packets/holdout/answers.json`) were written and committed after that freeze and before any check ran on them. Result on first sight: **15 of 15** matched, 0 false alarms, 0 misses.

**This run (rules v1.1.0, SHA-256 `bfbfbebb1ebc94b0cb86c45525b363627317a63ab06efa8cf169e873f91ee934`).** The rules were changed and re-frozen after a review of the live site: the verdict now covers only the chain of the plot being checked, same-person questions are asked once per pair of names, and one summary names the plot. These cases were already known by then, so this re-run only shows the changes broke nothing; the first-sight result above is the one that counts. Cases and answers were not edited.

This report is written by `python scripts/run_holdout.py`.

The hold-out data is fictional and was made by us, so this is an honest check of the rules on cases they were not tuned on, not proof of how they do on real papers.

Hash of the rules this report ran: `bfbfbebb1ebc94b0cb86c45525b363627317a63ab06efa8cf169e873f91ee934` (matches the freeze), rules v1.1.0.

## Totals

- Cases matching the expected answer exactly (verdict and rules): **15 of 15**
- Problem cases where every expected problem was found: **9 of 9**
- Clean and look-alike cases with no problem reported: **6 of 6**
- False alarms (a clean case not reported as NO PROBLEMS FOUND): **0**
- Expected problems missed: **0**; extra findings: **0**

## Per case

| Case | Region | Kind | Expected | Got | Match |
|---|---|---|---|---|---|
| `us-h01-sold-twice`: same owner sells the same lot to two buyers | us | problem | STOP (R2) | STOP (R2) | yes |
| `us-h02-poa-after-revocation`: agent sells after the owner cancelled the power of attorney | us | problem | STOP (R3) | STOP (R3) | yes |
| `us-h03-unpaid-loan`: a recorded loan on the lot has no release before the sale | us | problem | ASK YOUR LAWYER (R5) | ASK YOUR LAWYER (R5) | yes |
| `us-h04-clean`: two ordinary sales, nothing missing | us | clean | NO PROBLEMS FOUND (none) | NO PROBLEMS FOUND (none) | yes |
| `us-h05-loan-was-closed`: look-alike: a loan was recorded, but its release is in the papers before the sale | us | tricky | NO PROBLEMS FOUND (none) | NO PROBLEMS FOUND (none) | yes |
| `in-h06-heir-never-signed`: after the owner died, one of two legal heirs sold without the other | in | problem | STOP (R7) | STOP (R7) | yes |
| `in-h07-oversold-split`: three plots sold out of one survey number add up to more than it measures | in | problem | STOP (R4) | STOP (R4) | yes |
| `in-h08-poa-after-death`: agent sells under a power of attorney two years after the owner died | in | problem | STOP (R3) | STOP (R3) | yes |
| `in-h09-clean-all-heirs-signed`: the owner died and both legal heirs signed the sale together | in | clean | NO PROBLEMS FOUND (none) | NO PROBLEMS FOUND (none) | yes |
| `in-h10-lookalike-names`: look-alike: two women named Chandrakala with different fathers own different plots | in | tricky | NO PROBLEMS FOUND (none) | NO PROBLEMS FOUND (none) | yes |
| `ke-h11-clean`: a purchase and one later sale | ke | clean | NO PROBLEMS FOUND (none) | NO PROBLEMS FOUND (none) | yes |
| `ke-h12-heir-never-signed`: after the owner died, one heir sold without the other heir | ke | problem | STOP (R7) | STOP (R7) | yes |
| `ke-h13-oversold-split`: plots carved out of one title add up to more than the title measures | ke | problem | STOP (R4) | STOP (R4) | yes |
| `ke-h14-clean-gift`: a purchase, then a gift to a daughter | ke | clean | NO PROBLEMS FOUND (none) | NO PROBLEMS FOUND (none) | yes |
| `ke-h15-unpaid-loan`: a charge to a savings society has no discharge before the sale | ke | problem | ASK YOUR LAWYER (R5) | ASK YOUR LAWYER (R5) | yes |

## Missed problems

None.

## False alarms and extra findings

None.

Any miss above stays as a known limit of the frozen rules; it was not fixed to improve these numbers.

## What the hold-out run found outside the rules

- One display difference between the command line and the browser: an area written as `2.0` printed as "2.0 ha" in Python and "2 ha" in the browser (case `ke-h13-oversold-split`, caught by `tests/test_web_parity.py`). The fix is in how `plottwist/loader.py` reads numbers. No rule and no answer changed; the frozen hash is unchanged.

Sample data is fictional. This is not legal advice.
