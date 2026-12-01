---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.20
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/property/ceiling.test.ts
supersedes: none
---

**What.** The fix pass's mutation check of ceilingWidenings replaced each `widen(` call with `void (() => 0)||(`. On a call with a trailing comma that is a parse error. Every mutant then failed to compile, and was counted killed whatever the tests did. So the claim "all 37 widen calls are killed" in docs/log/2026-12-01-e2-20-failure-review-ceiling-misses.md was unsupported when written.

**Why.** "Killed" was read from a non-zero exit, not from a failed assertion.

**Result.** The verifier reran it with a defined no-op: all 37 killed, 34 by both files, 3 by the unit file alone (or_review added, an owner route added, a weaker safety scan). The check was rewritten the same way: `noWiden(` with a defined no-op, killed only on an AssertionError, naming the file that kills it. It was rerun after the verification fixes (docs/log/2026-12-01-e2-20-finding-widen-mutants.md).

**Consequence.** A mutant counts as killed only on a failed assertion.
