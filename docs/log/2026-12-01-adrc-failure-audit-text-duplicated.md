---
date: 2026-12-01
author: claude-agent
type: failure
card: ADRC
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/tasks/PC7.md
  - docs/tasks/PC9.md
supersedes: none
---

**What.** Commit 6fcb6287 (the lead's answer 3) wrote the tau2-bench audit passage twice into the pre-registration's H5 pilot paragraph, and the audit step twice into cards PC7 and PC9; the review of card ADRC found it (blocker B1).

**Why.** The editing script stopped partway, and the rerun's guard skipped an edit only when its old text was gone; for an edit that appends after its old text, the old text stays, so the rerun applied it again. `make lint-docs` and the tests do not look for repeated passages.

**Result.** The second copy was deleted in each of the three places, the H5 paragraph's garbled clause fixed (review S6), and every other edit of that script checked to appear once.

**Consequence.** An appending edit is now guarded on its new text, not its old.
