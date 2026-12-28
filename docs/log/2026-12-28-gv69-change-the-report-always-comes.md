---
date: 2026-12-28
author: claude-orchestrator
type: change
card: GV69
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/src/plane/erasures.ts
  - packages/server/src/erase.ts
  - packages/cli/test/erase-report.test.ts
supersedes: none
---

**What.** Once an offboarding has erased, its report is made whatever the store or a file fails after it, on the CLI, `POST /erase` and `memory_erase`. A receipt that fails is said beside the report as `receipt_error`, exit 1. The CLI names each record left or not found.

**Why.** An operator who is told only of an error does not know that a person's memory is gone, nor what of it is still in a folder.

**Result.** Where only the log can stop the report, the error says how many items are erased, that this stands, and to run again. A log that met no fault keeps its report's words and its receipt's fields.

**Consequence.** No migration. One test of card ERASE-RES expected the error of a failed put-back; it now expects the report that names it.
