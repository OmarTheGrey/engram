---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/README.md
supersedes: none
---

**What.** ADR 0068 (ask the twin as the asker: one read through the read filter as the asker, narrowed to the person's admitted items; every ask, evidence or refused, names the asked person in the logged reason only), drafted by card TW13 as ADR XXXX, takes its number at merge and is accepted.

**Why.** Card TW13 passed an independent review and a fix pass closing all seven findings; the lead's delegation of 2026-12-03 covers accepting a card's decision record.

**Result.** Every reference on the branch, in documents and code comments, names 0068; `make api` regenerated the files whose descriptions cite it.

**Consequence.** Card TW14 builds the owner's record on the logged person and the trimmed reason.
