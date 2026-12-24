---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/timing-parity.test.ts
  - packages/server/test/timing-parity-route.test.ts
supersedes: none
---

**What.** On the base, the property found two paths whose work grew with hidden state. A read on a log that held a withhold read every row of the withholds table (rows grew by each hidden withhold or pause). A returned item whose lineage named an id read that id's row, so a hidden item there cost a row and a parsed body that an absent id did not; a read by id did the same.

**Why.** The first was card GV49's recorded finding; the second was not recorded. Every other statement of the guard path, its resolve, fetch, filter, rank and record, already read only the asker's reach after cards GV3 to GV5.

**Result.** Both fixed without changing a decision; the 19 replays and GateMem are unmoved.

**Consequence.** The disclosure rule (visible.ts idShownTo) shows only an item in reach, so the bounded lookup is exact.
