---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/test/property/principal-snapshot.test.ts
  - docs/architecture.md
supersedes: none
---

**What.** Merged mechanically, GV51's carry undid GV19's closing of GV52's row 9 on a handle with the carry on. A rebuild elsewhere moves only the epoch row's generation; `settle` turned each snapshot into a shell, and when the epoch's event was the shell's head the carry read no events and served the columns read before the repair. A new test (projection edited by hand on one handle, built on the other, repaired by `rebuild`) failed on SQLite and Postgres.

**Why.** Neither card saw the other: the carry trusts that every change since its head is named by an event, which a rebuild is not.

**Result.** `ReachKey` carries the generation and `settle` drops everything, shells and slices, when it moves; chosen over a check in `carry` alone, since nothing read before a repair should be kept. The test passes on both backends; the carry-limits finding's rebuild half is closed.

**Consequence.** None.
