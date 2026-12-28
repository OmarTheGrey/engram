---
date: 2026-12-28
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/sources.ts
  - packages/perf/test/inventory.test.ts
  - packages/perf/test/run.test.ts
  - "make speed LIST=1"
supersedes: none
---

**What.** Part a of card GV59: `packages/perf` holds the list of everything Engram does, and `make speed LIST=1` prints it.

**Why.** What is not on the list is not measured, and stays slow unseen.

**Result.** The list has 1,649 entries over 14 surfaces, 516 of them Twin's or Distill's. Names come from what each surface already goes by, or from its syntax tree where it keeps no list; none is copied by hand. A command, a route, a tool, a page and a Plane method planted into those sources are each found to have no entry, and ones taken out are found to be gone. 530 examples ran in this process on a prepared world and were answered. No timing was taken.

**Consequence.** Part b runs these entries. A later card that adds a command, a route or a page adds its entry, or this test fails.
