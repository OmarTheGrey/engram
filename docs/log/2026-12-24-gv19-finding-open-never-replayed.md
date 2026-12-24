---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** Before this card no open replayed the log: the projection is stored and kept in appendEvent's transaction, and only `rebuild()` (repairs, the projection check's in-memory copy, tests) replayed every event. A projection behind the log was only recounted at its head (`countedHead`), never projected.

**Why.** Read to place the card's "opening a log replays the tail".

**Result.** The snapshot serves `rebuild()` and an open whose projection is lost or behind; the projection check keeps a full replay into its copy, so it stays independent of any snapshot.

**Consequence.** Card GV22's million-event run is where the open's cost on a damaged log would be measured.
