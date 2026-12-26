---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/plane/store-change.ts
  - packages/server/src/workspace.ts
  - packages/cli/test/lease.test.ts
  - docs/postgres.md
supersedes: none
---

**What.** The first review's fixes: its five blocking findings (five `failure` entries of this card) and its small ones. A server asks for the lease before it migrates a log that has a lease table. The lease's session asks for keepalives, so a failed host's lease ends within about a minute. The documents say `prepare: false` was already the driver's default there.

**Why.** Pilot-run code edited: `postgres.ts`, `postgres-worker.ts`, `plane/write.ts`, `promote.ts`, `grants.ts`, `commit.ts`, `adopt.ts`, `offboard.ts`, `approvals.ts`; also `twin/slots.ts`. Registered bytes: gv21-finding-registered-bytes-round-1.

**Result.** The search of gv21-finding-held-writes was made again: no code in `packages/` catches a server error from a write inside a transaction. Not closed: a lease URL of its own, documented, since checking that two URLs name one log is a card's work.

**Consequence.** Backlog: that URL; card GV48's real network.
