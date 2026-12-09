---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW17
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - Makefile
supersedes: none
---

**What.** The review replayed 5 of the 14 `RUNNER_FIXTURES` configs; this card's own gate replays all 14 offline, each a miss an error.

**Why.** The registered-bytes claim rests on every fixture, not a sample.

**Result.** The fix pass replays all 14 again on the rebased branch (the final message has the tail).

**Consequence.** None.
