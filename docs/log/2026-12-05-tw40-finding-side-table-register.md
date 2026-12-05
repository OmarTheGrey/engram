---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/side-tables.ts
  - packages/core/src/plane/offboard.ts
  - docs/tasks/TW8.md
supersedes: none
---

**What.** Card TW40 merged before card TW8, which the plan names as the creator of the register of person-keyed side tables, so TW40 created it: `packages/core/src/side-tables.ts`, its first entry `consent_opt_outs`.

**Why.** The plan's rule 10: what a card stores about a person is erased with the person.

**Result.** An offboarding runs every registered sweep in the transaction that appends its report (and shreds the keys under shred), and the deletion report counts rows removed per table (`erased.side_table_rows`). Card TW21's source cache is files outside the log, erased beside the offboarding, not in this register.

**Consequence.** Cards TW8, TW11, TW18 and TW28 add one entry each; card TW29 checks the list against the migrations.
