---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/who-can-read.ts
  - packages/core/src/items.ts
  - packages/core/test/property/timing-parity.test.ts
  - docs/architecture.md
supersedes: none
---

**What.** What the review left stated, not changed. Who-can-read and its clearance check judge the clearance of a read declaring no purpose, so a reader cleared only for payroll reads an item by memory_get for payroll that who-can-read refuses it as unknown: it fails closed. The parity arm measures statements, rows returned, bodies and hashes; the index entries and pages a database visits to drop a hidden row inside a reached scope still move with such rows, as for a withheld item, and the architecture text now says so.

**Why.** Recording the review's non-blocking points.

**Result.** Not built here, and named for a later card: a purpose on who-can-read and on a policy test's operator question, and the asker's own clearance shown in a read's, a guard's and explain's answer (a function of the policy and the asker alone).

**Consequence.** Backlog items in PR.md.
