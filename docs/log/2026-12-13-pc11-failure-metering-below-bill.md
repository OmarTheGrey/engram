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

**What.** Two pins could be metered below their bill: Qwen3.5 9B's cache reads at 0, and Terra's cache writes above its input price with no ledger term; a test skipped the cache check.

**Why.** A mistake in card PC11's first build, found by its independent review.

**Result.** Metered at the higher price, tested.

**Consequence.** Recorded in the fix pass's change entry.
