# Real cases

Each packet follows the order of events in a published court judgment or US Department of Justice press release. Every person, place, plot number and exact date is changed; only the order of events and the rough gaps between them are kept. Each folder's `source.md` links the source and summarises it in our own words.

Written by `python scripts/report_real_cases.py` (the cases come from `python scripts/make_real_cases.py`). These cases were written and checked before the rules were frozen, so they show coverage, not an unseen test. The unseen test is [HOLDOUT.md](HOLDOUT.md).

| Case | Problem | Source | Check that should fire | Checks that fired (verdict) | Match |
|---|---|---|---|---|---|
| [poa-sale-after-owner-died](../packets/real_cases/poa-sale-after-owner-died/source.md) | Power of attorney used after the owner died | [Rajasthan High Court, 2007](https://indiankanoon.org/doc/396999/) | R3 | R3 (STOP) | yes |
| [poa-sale-after-revocation](../packets/real_cases/poa-sale-after-revocation/source.md) | Power of attorney used after it was cancelled | [Madras High Court, 2026](https://indiankanoon.org/doc/60193447/) | R3 | R3 (STOP) | yes |
| [double-sale-same-year](../packets/real_cases/double-sale-same-year/source.md) | Same land sold twice | [Jharkhand High Court, 2025](https://indiankanoon.org/doc/24941328/) | R2 | R2 (STOP) | yes |
| [double-sale-decades-later](../packets/real_cases/double-sale-decades-later/source.md) | Same land sold twice | [Supreme Court of India, 2024](https://api.sci.gov.in/supremecourt/2022/27766/27766_2022_7_1502_53819_Judgement_19-Jul-2024.pdf) | R2 | R2 (STOP) | yes |
| [heirs-left-out-after-death](../packets/real_cases/heirs-left-out-after-death/source.md) | Legal heirs never signed | [Supreme Court of India, 2025](https://api.sci.gov.in/supremecourt/2007/30122/30122_2007_17_1501_60158_Judgement_17-Mar-2025.pdf) | R7 | R7 (STOP) | yes |
| [father-sold-while-alive](../packets/real_cases/father-sold-while-alive/source.md) | Look-alike: heirs say they never signed | [City Civil Court, Bengaluru, 2021](https://indiankanoon.org/doc/8872473/) | none (look-alike or known limit) | none (NO PROBLEMS FOUND) | yes |
| [sold-with-bank-mortgage](../packets/real_cases/sold-with-bank-mortgage/source.md) | Sold while a bank loan was unpaid | [District Court, Delhi, 2011](https://indiankanoon.org/doc/177670658/) | R5 | R5 (ASK YOUR LAWYER) | yes |
| [remaining-portion-oversold](../packets/real_cases/remaining-portion-oversold/source.md) | More land sold than exists | [Madras High Court, 1962](https://indiankanoon.org/doc/1209790/) | R4 | R4 (STOP) | yes |
| [forged-deed-dead-owner](../packets/real_cases/forged-deed-dead-owner/source.md) | Deed in the name of an owner already dead | [US Attorney's Office, Eastern District of Virginia, 2025](https://www.justice.gov/usao-edva/pr/richmond-fraudster-sentenced-four-years-prison-using-false-documents-take-possession) | R8 | R8 (STOP) | yes |
| [impersonated-living-owner](../packets/real_cases/impersonated-living-owner/source.md) | Seller impersonation of a living owner | [US Attorney's Office, Southern District of Florida, 2025](https://www.justice.gov/usao-sdfl/pr/nigerian-national-sentenced-federal-prison-fraud-scheme) | none (look-alike or known limit) | none (NO PROBLEMS FOUND) | yes |

**10 of 10** cases matched. R6 (same-person questions) is left out of the comparison because it asks rather than flags.

A flag means "ask about this before paying", not a court finding. In the revocation case the court upheld the sale because the cancellation was not proved to have reached the buyer; the papers still show a sale after a registered cancellation. The living-owner impersonation case is a known limit: nothing in the papers is wrong, so only checking the seller's identity catches it.

Sample data is fictional. This is not legal advice.
