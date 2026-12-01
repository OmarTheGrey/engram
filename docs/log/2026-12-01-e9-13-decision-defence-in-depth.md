---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** On SQLite a sealing handle sets `secure_delete`, and a shredding offboarding runs `wal_checkpoint(TRUNCATE)`; nothing on Postgres.

**Why.** ADR 0051 decision 9 names both; Postgres's VACUUM does not zero.

**Result.** The shred row reports the wrapped keys found in the log's bytes per backend.

**Consequence.** Postgres keeps the wrapped keys until the operator rotates (finding).
