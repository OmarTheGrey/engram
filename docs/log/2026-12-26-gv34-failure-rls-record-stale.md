---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/bench/test/rls-baseline.test.ts
  - research/configs/rls-baseline.json
  - research/tests/test_rls_baseline.py
supersedes: none
---

**What.** The rebase over card GV46 broke one of its tests: it asked that a guard naming an audience be refused, naming card GV34. Its config's expressiveness table answered `no` for the guard, and one of its limits said the guard refuses such a call.

**Why.** Card GV46 merged while this card was in review, and pinned what was true then.

**Result.** The test now shows the opposite on the benchmark's own subset: finance is given a sensitive fact with a colleague or its owner present, and not with someone outside finance. The table answers `written`, the two sentences are corrected, and the row is rerun by its script. The change is made after that experiment's results were read; it moves no figure, since the run names no audience.

**Consequence.** What the guard would return on the audience probes, told who is present, is still not measured.
