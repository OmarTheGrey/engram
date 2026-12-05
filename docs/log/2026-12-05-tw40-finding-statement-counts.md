---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/src/policy/evaluate.ts
  - packages/core/src/plane/promote.ts
supersedes: none
---

**What.** The review's F2: with no declaration the branch asked more statements than main. Counts now, beside main at 01f70437:

| scenario | main | branch |
|---|---|---|
| person write, its check | 17, 5 | 17, 5 |
| team write | 15 | 15 |
| denied write, its check | 6, 3 | 6, 3 |
| non-member denial | 6 | 6 |
| owner's acceptance | 23 | 22 |
| read | 8 | 8 |
| offboarding | 35 | 36 |

**Why.** The amendment claimed nothing more was asked.

**Result.** Declared rows are judged last, on allowed writes only, sharing the erasure check's read of the scope's marks; acceptance reads those once. Offboarding's extra is its DELETE. The plane-overhead pins did not move: `h2-perf-budget` needs no rerun.

**Consequence.** Closed; the amendment states these counts.
