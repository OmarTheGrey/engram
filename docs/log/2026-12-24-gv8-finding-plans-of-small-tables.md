---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/src/plane/withhold-table.ts
supersedes: none
---

**What.** With two withhold rows in the plan test's log, both planners chose a full scan of the withholds table after ANALYZE, for the old per-person seek as well as the new statement.

**Why.** A planner scans a table of a page; a plan only shows a seek when a scan would cost more. The test now seeds 3,000 withhold rows of 1,000 persons who hold no item, and SQLite's statement runs the person list as a CROSS JOIN's outer loop.

**Result.** Every withhold statement on the guard path is planned as a seek on both backends, fresh and analysed.

**Consequence.** A guarded table's plan check needs a table large enough to make a scan dear.
