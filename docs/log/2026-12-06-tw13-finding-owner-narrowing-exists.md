---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/TW13.md
  - packages/core/src/plane/read.ts
supersedes: none
---

**What.** The card, read on main at `88269a5f`, says `ReadQuery` has no scope or owner filter, so the person filter narrows after the read. Since card TW6 (#255) `ReadQuery.within` narrows by owner where the read filter decides.

**Why.** Checked against the code before writing the ADR.

**Result.** The ask reads with `within.owner`, so the read event names only the person's items and counts no other owner's; filtering after a plain read would have recorded other owners' items under the ask, which card TW14's record of what a twin told would then over-report.

**Consequence.** ADR XXXX records the change from the card's text; `filteredRead` gains only the `admitted` option.
