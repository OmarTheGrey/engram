---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW25
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - fixtures/cassettes/tw-extract-fixture
  - packages/runner/scripts/run.ts
supersedes: none
---

**What.** Recording the extraction fixture afresh (`run.ts --record` on a copy of its config naming a temporary cassette folder), from its scripted model, reproduces the three committed cassettes byte for byte.

**Why.** The review asked whether the committed cassettes are what the script and the current request build give, after the fix pass changed the runner.

**Result.** The recording made 3 new scripted calls; `diff -r` against `fixtures/cassettes/tw-extract-fixture` found no difference, on the review's head and again after the fixes. No live model was called.

**Consequence.** The cassettes need no regeneration for this pass.
