---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV69
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/offboard-report.test.ts
  - docs/decisions/0010-retention-retires.md
supersedes: none
---

**What.** When a store cannot list the person scope for the sweep, a record that a crashed writer left there, under an id the log never recorded, can be adopted as the person's once the store lists again. This holds under redaction only.

**Why.** The report closes the erasure, so the scope takes writes again, and the plane cannot tell that record from a new memory. Under shred the scope's key is gone and is not made again, so adoption refuses the record under `engram/erasure/shredded`.

**Result.** Tested in both modes, on SQLite and Postgres.

**Consequence.** It needs a crashed write and a failed listing together, the run exits 1, and another run sweeps the record or, once adopted, erases it. Keeping the scope frozen would close the gap and could freeze a person for good.
