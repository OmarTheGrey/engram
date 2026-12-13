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
supersedes: docs/log/2026-12-13-gv2-decision-the-workload.md
---

**What.** 240 askers: asker 0 reaches 24 of 25 team scopes; the others 1, 2, 4, 10 or 18 scopes with probability 0.45, 0.30, 0.15, 0.08 and 0.02, the scopes drawn from the seed. Who asks follows Zipf weights (exponent 1) over a seeded ranking independent of reach. The 20 topic words are invented, letters only, none inside another or in any content. A run of 1,200 guards sees about 190 askers and 700 distinct questions.

**Why.** Five askers and 20 hyphenated topics made 100 pairs, always warm in a per-asker cache; a word index would split "topic-07" and match "topic" everywhere. The coordinator's decision, on the lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** Tested in `guard-harness.test.ts`.

**Consequence.** Cards GV4 and GV5 meet caches and an index they cannot flatter.
