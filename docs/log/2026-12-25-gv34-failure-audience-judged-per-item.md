---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/audience.ts
  - packages/core/src/items.ts
  - packages/core/test/unit/plane/audience-work.test.ts
supersedes: none
---

**What.** The first review: the audience was a predicate over the asker's whole reach. On 20,000 items in ten teams, a guard over one candidate read 6 rows alone and 38,005 with one member who reads one team, under the log's write lock; a thousand members took seconds. The build's own entries said no statement was added.

**Why.** The predicate named no persons, so the count of what is reached was taken over every row, bodies included (cards GV51 and GV52 undone on this path), and the plan test sees that each statement seeks, never how many rows it seeks.

**Result.** audience-work.test.ts failed first. The audience is now resolved once per call; the same guards read 6 or 7 rows at 2,000 and at 20,000 items.

**Consequence.** A change to the guard path needs a counted-work test whose reach grows, not only a plan.
