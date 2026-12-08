---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW25
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/runner/src/extract.ts
  - packages/runner/test/extract.test.ts
supersedes: none
---

**What.** A candidate the span check refuses, a duplicate and an unchanged keyed candidate leave no event in the plane's log; their reasons are only in the run's `results.jsonl`.

**Why.** The run writes through `Plane.write` only what it means to store; the refusals are decided in core's pure `landExtracted` and in the runner, before the gate.

**Result.** Card TW24's review reads the log, so it cannot show what extraction held back or why. Left as is in this pass.

**Consequence.** A later card may record each refusal as an event of its own, or have the review read the run's results beside the log.
