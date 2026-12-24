---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/snapshot.ts
  - packages/core/src/events.ts
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** Two snapshots are kept (`SNAPSHOTS_KEPT`), the latest and one to fall back to. The opener rebuilds only on a cut log whose projection head is missing, at another seq than the last event, or names another event there.

**Why.** A stored projection is already current at every open, so replaying at each open would be pure cost; the snapshot matters when the tables are lost (a restore without them, a hand edit repaired) and in `rebuild()`. Two bound the storage to two projections.

**Result.** A log never cut costs one catalogue read and one row read at open and is otherwise untouched; the property's open case restores a lost projection byte for byte.

**Consequence.** Card GV24 may surface the snapshot's size; card GV22's load run may measure the open.
