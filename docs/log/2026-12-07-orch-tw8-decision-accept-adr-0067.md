---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW8
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0067-the-person-confirms.md
  - docs/decisions/README.md
supersedes: none
---

**What.** ADR 0067 (the person confirms: a guess becomes the person's statement only by the person's own act, the link read from the log), drafted by card TW8 as ADR XXXX, takes its number at merge and is accepted.

**Why.** Card TW8 passed an independent review and a fix pass closing all nine findings; the lead's delegation of 2026-12-03 covers accepting a card's decision record.

**Result.** Every reference on the branch, in documents and code comments, names 0067; `make api` regenerated the files whose descriptions cite it.

**Consequence.** Card TW13's new record takes the next number, 0068, when it merges.
