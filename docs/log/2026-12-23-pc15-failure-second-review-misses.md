---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC15
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_guard_baselines.py
  - packages/runner/test/guard-models.test.ts
supersedes: none
---

**What.** The fix pass missed one blocking defect and three smaller ones the second review found. Each new test failed on the fix pass's code first: the table with a baseline lacking 60 of the guards' checkpoints (KeyError, no such count); an unrebuilt reply counted as a read with a null time; a template check on another endpoint, or naming none, accepted. A session given twice across files was already refused, by the bootstrap's own repeat check, with a message that did not say why; the new test asked for the named refusal.

**Why.** The first fix covered baselines wider than the guards, the case it was shown, and not the converse.

**Result.** Three table cases and two runner cases pass after the fix.

**Consequence.** A shared-set rule is tested from both sides.