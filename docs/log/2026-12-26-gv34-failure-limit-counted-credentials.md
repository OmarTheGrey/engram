---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/core/test/unit/plane/audience.test.ts
  - packages/server/test/audience.test.ts
supersedes: none
---

**What.** The second review: an audience within the documented 1,000 ids was refused. The limit was applied to the actors the ids resolve to, so 667 ids, half of them held under two keys, answered 400 with "audience names 1001 actors", and 1,000 ids with "1500 actors". The caller could not shorten a valid channel, and the message told it how many credentials the server holds for the people it named, which the card forbids.

**Why.** Core counted its list. No test held an id with several actors near the limit.

**Result.** Two tests failed first, in core and over `POST /guard`. Distinct ids are counted; an actor given twice is one. A thousand ids held as 1,500 actors answer 200, each actor narrowing.

**Consequence.** A limit is tested in its caller's units, through the surface.
