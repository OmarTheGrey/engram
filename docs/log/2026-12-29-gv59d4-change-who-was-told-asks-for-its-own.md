---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/disclosures.ts
  - packages/core/test/property/whole-log-answers.test.ts
supersedes: none
---

**What.** The owner's record of what was told to whom is read from the owner's items, the readers their grants ever named, and the reads that gave those items.

**Why.** It parsed every explanation in the log, half a gigabyte in the baseline's world, to show a few reads.

**Result.** `POST /twin/disclosures` 8.7 s before and 0.33 s after, the console's page 6.7 s and 0.45 s, in turn on one busy PC (`packages/perf/scripts/speed.ts`, card GV59's task file). A reader's other reads return no row, so the work does not tell the owner of them. The record equals the code before over generated logs, for one item and for all.

**Consequence.** What is left is one walk of the events for the asks of a person's twin, which are told apart only by their reasons' last words. The migration's lanes would index them.
