---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/hits.ts
  - docs/decisions/0076-a-guard-asks-its-reach-about-its-hits.md
supersedes: none
---

**What.** On Postgres a column for confidence and an index over what liveness is judged by save a guard time only together.

**Why.** Both were left as the next step. They were tried on copies of one log of 100,000 items, twice, with an unchanged copy as control.

**Result.** The fetch visits 1,001 item rows on average for 447 matches. The index alone halves that and saves no time, and only once the withhold condition seeks the body apart. The column alone takes the fetch from about 10 to 7 ms. Both visit one row and take 6.5. The guard's median fell by 5 to 7 ms with both; the rest moved less than the control. Round trips stay at three. The index is 15 MB beside 137.

**Consequence.** One migration for both, after plans are kept, and only if the service level is still missed.
