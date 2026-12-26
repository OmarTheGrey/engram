---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/withheld-counts.ts
  - packages/core/test/unit/plane/withheld-counts.test.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** The withheld-recall counts did not resist a comparison of two answers: one more guard moved 6 to 7, though the page, the tool and the card said the counts tell nobody about one person.

**Why.** A minimum hides a small count, not a change in a large one. A caller could also choose any minimum, and so find a count exactly, and could subtract it from the statistics' own total.

**Result.** Counts go in steps of five and the minimum is a multiple of five. A cell is not shown when the rest of a total its reader knows would be 1 to 4. Zero is told as zero. The claim is gone everywhere.

**Consequence.** One act can still cross a step, so an actor the operator names with --stats-reader is trusted as a reader of the decision export is, and every surface says so.
