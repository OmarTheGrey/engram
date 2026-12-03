---
date: 2026-12-03
author: claude-agent
type: finding
card: E8.7
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/visible.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** A write that moves an item to another scope records `scope_from: null`, so the old scope's members do not see the move on their timeline.

**Why.** Found when the projection over visible events left a moved item's finding open for a member of its old scope; visible.ts shows a promotion out of a scope to its members, but a moving write names only its target.

**Result.** The findings projection judges openness over the whole log (a decision entry); the timeline gap stays.

**Consequence.** Backlog row "A move's event names only its target"; changing it moves the leakage row.
