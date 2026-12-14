---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/guard-workload.json
  - packages/core/bench/workload.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** The workload file's choices: 25 team scopes; five askers each reaching 20 percent; a question is one topic word matching exactly 5 percent of the reach (10, 100, 1,000 items, the guard returning 10); a write is a new note; the rate counts guards, writes added so one call in ten is a write; preset medium; a store without search; the waiver, so no credential check.

**Why.** Exact shares make selectivity hold at every size. One word, because the present match takes any word as a substring. New notes keep every write allowed. A store's search is outside the level. The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** `guard-harness.test.ts` checks reach and selectivity at 1,000 and 10,000 items.

**Consequence.** Card GV5's word match may change the corpus; card GV8 adds hidden items at fixed reach.
