---
date: 2026-12-01
author: claude-agent
type: decision
card: RD2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0007-write-gate-and-source-isolation.md
  - packages/server/test/leakage.test.ts
  - docs/tasks/backlog.md
supersedes: docs/log/2026-11-28-e8-16-finding-write-id-oracle.md
---

**What.** A write or a check under a held id the writer may not see stays refused while a free id lands; the card closes every other part of that answer and leaves this one pinned.

**Why.** While ids are unique across scopes, accepting the write would break the id, and lying would put an allow in the log with no item. Ids unique per scope need a schema change (rule 5); ids the plane mints change every write surface. The asker must already hold the UUIDv7, and RD1 and RD2 keep ids from actors who may not ask for them.

**Result.** Held, erased and swept ids now answer a non-member alike (one rule, one reason); the held-versus-free difference is pinned in `EXPECTED_ORACLES` and in a backlog row naming both ways to close it.

**Consequence.** If wrong, a former member who kept ids can still test whether they are held.
