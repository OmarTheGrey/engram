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

**What.** A write or a check under a held id the writer may not see stays refused while a free id lands; this part stays pinned.

**Why.** With ids unique across scopes, accepting the write breaks the id and lying logs an allow with no item. Per-scope ids need a schema change (rule 5); plane-minted ids change every write surface. The asker must already hold the UUIDv7.

**Result.** Under the item's own id, held, erased and swept ids now answer a non-member alike (one rule, one reason, one provenance note); a lineage naming an erased id does not (review RD2-1, its own backlog row). Held versus free is pinned in `EXPECTED_ORACLES` and a backlog row.

**Consequence.** If wrong, a former member who kept ids can still test whether they are held.
