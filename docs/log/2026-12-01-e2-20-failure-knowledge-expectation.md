---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.20
chapter: results
pillar: govern
hypothesis: none
evidence:
  - research/configs/policy-cases.json
  - research/results/h1-policy-cases.json
supersedes: none
---

**What.** The proof-of-concept config's expected `within` for "knowledge within medium" was false. The first run gave true: 9 of 10 pairs as expected.

**Why.** The expectation was written from the knowledge profile's stance without reading it field by field. Against medium it narrows on every dimension and opens none: org takes user and document only, the role and team floors are higher (0.6, 0.7), team review is on, grants.expiry_cap is on, and two more lints are listed, which never widen.

**Result.** The expectation was corrected to true, and the result's limits say so. The run now gives 10 of 10 pairs as expected (h1-policy-cases.json, totals.pairs_as_expected). The tool's answer was not changed.

**Consequence.** pairs_as_expected checks the bundled policies' stated stances against the diff; it is not an independent prediction.
