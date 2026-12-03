---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - docs/decisions/0057-scope-diff-as-the-timeline-at-two-points.md
supersedes: docs/log/2026-12-03-e8-10-decision-points-visible.md
---

**What.** The scope a move left is derived from the item's previous version among the events a caller passes, not recorded as the move event's `scope_from`; a member of that scope who may not read the new one is shown the event as a move out: id, mover, time, decision and rule, `scope_from` the scope left, `scope_to` null, no item, a reason saying only that it moved.

**Why.** Recording `scope_from` would change the bytes of every future move event, which registered runs may write; deriving it changes only what an answer shows. The rule id names the destination's level, not its scope, and is kept, as every shown event keeps its rule.

**Result.** The earlier decision's premise ("only the scope's events change its items, and a member sees all of them") now holds.

**Consequence.** A caller passing a slice of the log shows a move to fewer viewers, never more.
