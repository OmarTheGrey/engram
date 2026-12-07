---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW8
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/confirm.ts
  - packages/core/test/unit/plane/offboard-side-tables.test.ts
  - docs/decisions/XXXX-the-person-confirms.md
supersedes: none
---

**What.** A confirmation's link is a projection of the statement's own event, not a side table: the new item's provenance ref names the guess (`#confirms=<id>`) and its reason, which only `Plane.confirm` writes, says the person states the guess's words as their own. `confirmationOf` and `confirmationsOf` read it back; a ref alone is no confirmation.

**Why.** The card left the choice to its ADR. A table broke the erasure receipt's byte check (the failure entry); the event is already digested by the hash chain and redacted with the person, so the projection is tamper-evident and erased with no sweep.

**Result.** No migration, no register entry; after an offboarding no link of the person's is left to read (the offboarding test, SQLite and Postgres).

**Consequence.** ADR XXXX decision 5; ADR 0063's amendment of card TW8 records the departure from "a side table".
