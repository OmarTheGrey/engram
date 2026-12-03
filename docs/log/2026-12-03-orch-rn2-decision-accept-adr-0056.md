---
date: 2026-12-03
author: claude-orchestrator
type: decision
card: RN2
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0056-durable-runner-tasks-and-record-of-truth.md
  - docs/decisions/README.md
supersedes: none
---

**What.** ADR 0056 (The durable runner: one Pi Durable task per session, the results file is the record of truth, and every session not yet paid passes the width window and its own spend check), drafted by card RN2 as ADR XXXX, takes its number and is accepted.

**Why.** The lead's instruction of 2026-12-03, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me". The card went through a review (1 critical spend bug, 2 important) and a verification that killed runs at many points against the default runner; both found items fixed with tests.

**Result.** The file is renamed to 0056, its references in the card's files name ADR 0056, its status line names this acceptance, and the index has its row.

**Consequence.** The lead may overturn it.
