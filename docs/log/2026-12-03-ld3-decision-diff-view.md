---
date: 2026-12-03
author: claude-agent
type: decision
card: LD3
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** The scope diff keeps a removed item's content withheld from members, as the timeline does; the timeline's rule does not change: decision 10 of card LD3, the orchestrating session's, under the lead's instruction of 2026-12-03, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Why.** Card E8.10 asked whether a version the timeline no longer shows a viewer (retired, expired, outside its window, moved out) may show its content in the diff.

**Result.** One disclosure rule serves both views (`packages/core/src/visible.ts`); a removed item shows its id and cause only. Card E8.10's branch closes its backlog row as decided; this card records the row.

**Consequence.** No change to the timeline.
