---
date: 2026-12-03
author: claude-agent
type: change
card: FLAKE
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/backends.ts
  - packages/core/test/db/backends.test.ts
  - packages/core/test/replay/rebuild.test.ts
supersedes: none
---

**What.** The review's two minor findings and four nits: `logEmptier` refuses a handle that keeps the chain or seals (`keepsChain`, `sealingProvider`), when made and on each run, and its comment states it is for bare handles; the helper's test fills all eleven tables (one plain insert into each side table) and asserts every table but `schema_migrations` is non-empty before emptying; a new test checks both refusals.

**Why.** Per-handle chain and sealing state lives beside the Db and survives the delete, and the old test filled 4 of the 11 tables, so an emptier skipping the side tables passed it.

**Result.** Mutations, each failing both backends: skipping the six side tables, 2 failed of 5; dropping the refusals, 2 failed of 5. Nits: "one round trip", a shrink-step note in rebuild's header, the roadmap's open list no longer names the fixed finding, "marked done" in the card.

**Consequence.** The backlog row and card name PR #218.
