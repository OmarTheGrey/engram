---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.6
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/server/test/procedures.test.ts
supersedes: none
---

**What.** The first run of the route test failed: its expected counts (1, 0, 0, 0) and order were written before the replays were read.

**Why.** The values must come from the fixture, not memory.

**Result.** Computed from the replay files (2, 3, 1, 0 of 5; D3's admitted one 4 of 5) and the order of D3's writes; the test passes.

**Consequence.** None.
