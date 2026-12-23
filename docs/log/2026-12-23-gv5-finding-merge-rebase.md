---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV5
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/test/bench/count.test.ts
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/src/log/projection-verify.ts
supersedes: none
---

**What.** The merge rebased the card onto card GV4 (f95960d08), which took migration 15 for the reach epoch, so the text index is migration 16 and every reference names 16.

**Why.** Both cards added a projection beside the items, so nine files conflicted: the migration list, the residue tier, the side-table register, projection verify, the guard plan list and the statement count pins.

**Result.** Each kept both sides; no logic changed. The statement pins add both deltas: a write 20 statements (GV4 one, GV5 two), a person write 22, a team write 18, an offboarding 69. The guard plan list and its table list hold both cards' statements and tables.

**Consequence.** The next migration is 17.
