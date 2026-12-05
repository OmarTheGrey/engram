---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW6
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/profile.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/retention.ts
  - packages/core/src/plane/retrieve.ts
supersedes: none
---

**What.** A twin profile is a read with no query text, so it returns, explains and records every item its reader may read in every scope, not only the person's.

**Why.** The card reads through `Plane.read`, which takes no scope (`ReadQuery`), and keeps the person's items afterwards.

**Result.** Each profile counts once toward the utility of every item it returned (ADR 0025's utility eviction counts read events' `item_ids`), as `engram read` with no query does; its event and explanations list the reader's other scopes' items too. On a plane with the core retrieval pipeline and a limit (the runner, the bench), the read is cut to that limit across all scopes first. No surface this card adds builds one.

**Consequence.** A scope filter on `ReadQuery` would close both; it changes the read path a registered condition reaches, so it is left to a card that proves its bytes (backlog).
