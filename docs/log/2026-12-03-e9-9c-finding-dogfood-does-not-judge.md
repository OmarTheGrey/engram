---
date: 2026-12-03
author: claude-agent
type: finding
card: E9.9c
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/dogfood.ts
  - packages/core/src/oracle.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** The twin dogfood's violation report judges grant changes with `grantChangeProblem` only, so it does not flag a log in which a held item's owner accepted it alone and granted it after.

**Why.** Wiring `acceptedHoldProblem` into `packages/core/src/dogfood.ts` is the report's card (E9.5's family), outside this card's scope; the report also does not know which policy wrote a log.

**Result.** The plane refuses the sequence from now on; logs written before this card are not re-judged. A backlog row names it.

**Consequence.** A follow-up may add it to the report's watch list.
