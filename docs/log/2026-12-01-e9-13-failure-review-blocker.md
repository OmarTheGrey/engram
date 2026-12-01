---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-01-e9-13-change-review-mark.md
supersedes: none
---

**What.** The independent review found a blocker the card's tests missed: the content's prefix alone decided whether a body was sealed.

**Why.** The tests wrote only plaintext that did not look sealed.

**Result.** Fixed with a plane-set mark and four scenario tests.

**Consequence.** Nothing.
