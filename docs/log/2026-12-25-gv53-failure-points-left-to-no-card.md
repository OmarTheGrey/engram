---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV53.md
  - docs/tasks/GV54.md
  - docs/log/2026-12-24-gv7-finding-review-limits.md
  - docs/log/2026-12-24-gv7-finding-refill-aggregate.md
supersedes: none
---

**What.** Six triage rows were left to "the next follow-up card", which did not exist, among them a real defect (row 15: on Postgres the idle limit can end a rollup or a seal). Two points of card GV7's findings were in no row. PR.md said every point left had a named card.

**Why.** The triage read the final-review entries and not every finding of the round that names a later card.

**Result.** The stub card GV54 lists the six, the two and the batch counts no surface shows, each with an acceptance test. The triage has 48 rows and names it by id. Two decisions of card GV8 that name a possible later card are stated limits, listed as out of scope there.

**Consequence.** A follow-up card's triage starts from a search of the logs for "later card" and "follow-up card".
