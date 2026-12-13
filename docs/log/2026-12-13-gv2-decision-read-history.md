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
  - packages/core/bench/seed-loader.ts
  - packages/core/test/bench/seed-loader.test.ts
supersedes: none
---

**What.** The log's read history is a workload parameter: none, 10,000 and 100,000 read events, seeded after the population by `seedReads`, each the event and explanation rows Plane.guard appends for a guard the asker population asks; the 100,000-event history extends the 10,000-event one. The service level is judged at 100,000 items with 100,000 read events.

**Why.** Every allowed write reads every read event (`retentionUsage`): the review measured a median write rising from 5.3 to 37.5 ms between no history and 14,000 events. At 20 guards a second a log gains 72,000 read events an hour. The coordinator's decision, on the lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** The loader's test shows a seeded history equal to Plane.guard's, byte for byte.

**Consequence.** Card GV3's before and after are comparable.
