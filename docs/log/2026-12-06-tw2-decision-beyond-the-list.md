---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW2
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/consistency.md
  - docs/tasks/TW2.md
  - docs/tasks/TW6.md
supersedes: none
---

**What.** Card TW2 did three things beyond its list, and chose one form for every Status line it set.

**Why.** The orchestrating session asked for the merged Twin cards' Status lines; the lead's words of 2026-12-05 ask for the fullest correct version.

**Result.** Status lines read "done, merged in #N (`hash`, date); built on branch X", keeping the rest of each line, since the commit and date let a reader find the merge without the forge; "awaiting review" and "awaiting the orchestrator" were dropped where the card merged. Rows I2 and M8 of the consistency file were judged again (`docs/log/2026-12-06-tw2-finding-more-stale-rows.md`), and the stale `engram erase` comment joined the "Stale wording" list. TW8, TW11, TW12, TW13 and the cards handed to other members were left alone. Rejected: closing the two backlog rows, which still have work left.

**Consequence.** None in code.
