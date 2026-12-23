---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/src/plane/read-reason.ts
  - packages/core/test/property/rollup.test.ts
supersedes: none
---

**What.** The review probed a chained SQLite log: Dana's item valid January to June, a read judged at March, a by-id read, an export, then a rollup. Afterwards `readValidAt`, `readByIdTarget` and `isExportEvent` gave null or false, the dogfood report counted a false `read_validity` violation (exit 1) and the export as a read.

**Why.** Live code parses the stored reason: the dogfood report, the Knowledge lineage's by-id mark, the subject access report's own events elsewhere, scope listings, the person's notices. Swapping the reason dropped all of it; the property compared reads, retention and counters only.

**Result.** The extended property failed on its first case, an export and a scope listing stubbed (seed 442922289).

**Consequence.** Fixed by keeping such reads live; see the decision entry on what a rollup moves.
