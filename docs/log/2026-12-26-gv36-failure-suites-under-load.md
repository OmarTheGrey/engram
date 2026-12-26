---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/tui/reach.test.ts
  - packages/server/test/noninterference.test.ts
  - packages/server/test/leakage.test.ts
supersedes: none
---

**What.** At 08e891925, over card GV21, three groups of suites ran beside other cards' and each exited 1: cli (2 of 1,888 failed), mcp with gateway, ui, view and scripts (2 of 1,652), server (3 of 564).

**Why.** Every failure is a 30-second limit; no assertion failed.

**Result.** The four files of the first two groups pass whole and alone at their unchanged limits, and on the tree below: twin, supersede, check-claims, and reach, which missed its limit alone on both trees at 97 per cent load and passed on both at 42. The server's two files, leakage's denied-id test and noninterference on Postgres, were not run again.

**Consequence.** The round was closed on the lead's word before the core suite, the rest, the invariants, pytest and the replays ran for this card; the pull request says so.
