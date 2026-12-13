---
date: 2026-12-13
author: claude-agent
type: failure
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC11.md
  - docs/log/2026-12-13-pc11-change-review-fix-pass.md
supersedes: none
---

**What.** The variance slices were placed before registered arms in their suites, so a slice could spend its run's cap first.

**Why.** A mistake in card PC11's first build, found by its independent review.

**Result.** They run last, tested.

**Consequence.** Recorded in the fix pass's change entry.
