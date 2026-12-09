---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/log/attestations.test.ts
  - docs/decisions/consistency.md
  - NOTICE
supersedes: none
---

**What.** Three things met rebasing over cards TW22, TW24 and TW34. TW34's attestations test pinned that migrating a log from before migration 11 applies `[11]`; with this card's migration 12 it applies `[11, 12]`, so the test now migrates up to 11. TW34 added consistency row I15 (refine, stated) to the pairs count, 199, but not to the refine count, 103; with this card's six rows the counts are 205, agree 71, refine 108 (stated 100). And a Python edit of NOTICE during the conflict read a `/tmp` path Windows Python cannot see, so the rebased NOTICE lost this card's two blocks for one commit; they are back.

**Why.** Cards built side by side each pin the log as they found it.

**Result.** The test passes (26); the summary adds up; NOTICE names both ports.

**Consequence.** None.
