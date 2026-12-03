---
date: 2026-12-03
author: claude-orchestrator
type: decision
card: E8.10
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0057-scope-diff-as-the-timeline-at-two-points.md
  - docs/decisions/README.md
supersedes: none
---

**What.** ADR 0057 (The scope diff: each side is what the read filter admits to a member at that point, cut by the events its timeline shows; a move out shows to the scope it left), drafted by card E8.10 as ADR XXXX, takes its number and is accepted.

**Why.** The lead's instruction of 2026-12-03, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me". The card went through a review (1 blocker, a time leak), two verifications (a moved-item omission, a guard-verdict leak through the move-out rule id), each fixed with tests.

**Result.** The file is renamed to 0057, its references in the card's files name ADR 0057, its status line names this acceptance, and the index has its row.

**Consequence.** The lead may overturn it.
