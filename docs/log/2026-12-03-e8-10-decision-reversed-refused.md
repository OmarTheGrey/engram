---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/diff.ts
  - packages/core/test/unit/diff.test.ts
  - test/e2e/scope-diff.e2e.test.ts
supersedes: none
---

**What.** Review finding E8.10-4: a `from` that lies after `to` is refused with 400, not answered with the sections swapped. Two seqs compare by seq and two times by time before anything is read; a seq against a time compares the resolved sides (the visible seq, then the judged time), for a member only.

**Why.** The contract calls `from` the earlier point and the screen titles its sections Added and Removed; a silent reversal shows an addition as a removal. Refusing is simpler than a directional diff and keeps every label true.

**Result.** A unit test for each of the three forms and an in-order control; a Playwright test sees the screen's alert. Both fail without the check.

**Consequence.** The resolved check runs only after membership, so a non-member never reaches it; a same-kind reversal is a 400 for anyone, decided from the asked points alone.
