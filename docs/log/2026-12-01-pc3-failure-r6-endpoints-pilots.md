---
date: 2026-12-01
author: claude-agent
type: failure
card: PC3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/rv6-endpoints.test.ts
  - research/configs/pilot-roster.json
  - "ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/runner"
supersedes: none
---

**What.** The `@engram/runner` project failed 6 of 655 tests: card R6's endpoint test, which checks every experiment config's pins against the endpoint snapshot of 2026-11-26, refused each pilot session config.

**Why.** The pilot configs pin card PC2's roster, read from the 2026-12-01 listing: the terra judge and the H4 models are not in R6's snapshot, and H4's model slots are `roster/<slot>`, not `prereg/M1`. The failure dated from the first pilot configs; the runner project had not been run on this branch until the runner change of verification N-3.

**Result.** The test now leaves the `pilot-` configs out of R6's snapshot rule and checks each against the roster instead: answer model, slot, answer routing, judge model and judge routing. The file passes, 31 tests.

**Consequence.** A pilot config is held to the roster that chose its endpoints.
