---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: none
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/govern-plan.md
  - docs/decisions/0072-govern-the-real-time-memory-guardrail.md
supersedes: none
---

**What.** The lead answered item 2 of the Govern plan's list the day it was written. H3 and H5 stay in the pilots. The pilots move to open-weight models with a new judge. All live runs stay under 150 dollars. The live runs are the project's last stage.

**Why.** The lead's words of 2026-12-13: "keep the rest as is for now", "run h5", "i want to keep total spend under 150$ ideally" and "we keep the testing to thew last stage of the project as we did before for max work concurrency and best results".

**Result.** The plan's section 14 and ADR 0072's decision 16 say item 2 is closed and point to card PC11. Items 1, 3, 4, 5 and 6 stay open.

**Consequence.** Card PC11 carries the roster, the sizes and the ceiling. Nothing in the pilots runs locally or on a free endpoint.
