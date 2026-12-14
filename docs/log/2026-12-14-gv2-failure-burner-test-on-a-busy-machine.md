---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/bench/open-loop.ts
supersedes: none
---

**What.** The outside-burner test compared others' load over two 5-second windows, and the background moved by more than a core between them: it failed in the bench run and alone (a difference of 0.78 cores the wrong way against the 0.6 required).

**Why.** A difference of totals on a machine whose other load swings by cores cannot isolate one core.

**Result.** The sampler reports a watched pid's own processor time and the side it was counted on; the tests assert the outside burner is counted in others' load at about a core (0.86 here, with others at 16.6) and the harness's own in the harness's figure (0.85), never in others'.

**Consequence.** The test passes on this busy machine.
