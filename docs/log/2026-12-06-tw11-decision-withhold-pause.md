---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/XXXX-withhold-and-pause.md
  - packages/core/src/policy/withhold.ts
  - packages/core/src/plane/withhold.ts
supersedes: none
---

**What.** ADR XXXX: a withhold is a row of the side table `withholds` (migration 10) naming an item, a facet or, for a pause, the whole person scope, with a level and an end; after the read filter admits an item, a row in force covering it keeps it from every reader but its owner. Decided by the orchestrating session under the lead's instructions.

**Why.** Card TW11's goal, the MemCtrl note's third control (Withhold), and ADR 0063's decision 8.

**Result.** Each set, release, pause and resume is one `gate` event with an existing op; no `schema_version` bump; offboarding deletes the rows through the register of person-keyed side tables. Rejected: a withhold as a grant change, which grantees see and which cannot hold a facet's later items.

**Consequence.** Cards TW10 and TW13 build on the routes and the read path.
