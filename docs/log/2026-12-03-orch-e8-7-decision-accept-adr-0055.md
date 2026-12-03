---
date: 2026-12-03
author: claude-orchestrator
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0055-lint-findings-as-a-projection.md
  - docs/decisions/README.md
supersedes: none
---

**What.** ADR 0055 (Open lint findings are a projection over the log; each resolve is a governed write that never raises provenance), drafted by card E8.7 as ADR XXXX, takes its number and is accepted.

**Why.** The lead's instruction of 2026-12-03, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me". The card went through a review (1 critical, 4 important findings) and a verification (5 items), each fixed with tests; the ADR contradicts no accepted ADR (docs/decisions/consistency.md rows N7 to N15).

**Result.** The file is renamed to 0055, its references in the card's files name ADR 0055, its status line names this acceptance, and the index has its row.

**Consequence.** The lead may overturn it.
