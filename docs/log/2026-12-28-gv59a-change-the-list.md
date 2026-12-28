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

**Why.** What is not listed is not measured, and stays slow unseen.

**Result.** The list has 1,761 entries over 14 surfaces, 537 of them Twin's or Distill's. Names come from what each surface already goes by, or its syntax tree. Other paths through one thing are kept by hand: the package's README says which, and what a scan cannot see. Things planted into those sources are found to have no entry, and ones taken out to be gone. Each entry carries what a right answer is, and every one a test can run was asked and held to it. No timing was taken.

**Consequence.** Part b runs these. A later card that adds a command, a route or a page adds its entry, or this test fails.
