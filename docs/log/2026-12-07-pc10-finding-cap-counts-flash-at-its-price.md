---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - packages/runner/test/pc10-spend.test.ts
  - packages/runner/src/spend-cap.ts
supersedes: none
---

**What.** The runner's spend cap now counts M1 at its pinned endpoint's listed price.

**Why.** The finding of 2026-12-05 showed the cap would have counted V4 Pro's input about nine times too low at `wafer/us`.

**Result.** Flash at `deepinfra/fp8` has ratios 3.75, 0.28125 and 0.9375 over pi-ai's catalogue (0.016, 0.64, 0.016), so a million input, output or cache-read tokens bill 0.06, 0.18 and 0.015; at H1's token mix a call bills more than three times its ledger cost. GLM-5.3 at `wafer/us` has 0.633637, 0.233334 and 0.632111. `packages/runner/test/pc10-spend.test.ts` checks each against the committed listing, and that every config pinning M1 pins Flash where a ratio exists.

**Consequence.** The ledger's catalogue dollars understate Flash's input, so only the converted total is read against a cap.
