---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - packages/core/test/unit/plane/conditional-purge.test.ts
supersedes: none
---

**What.** When a store answers "changed" for a record the plane would still judge the refused one, the purge records one store-failure deny, once per record (review finding CDEL-11).

**Why.** A store whose `list` and `read` give one record differently never matches, and the record stayed with no event.

**Result.** One read on the "changed" path only, compared by digest and note; no new event on a retry with the same reason. The test's store lists a derived `valid_from`; without the call the event is missing.

**Consequence.** The contract's doc comment states the requirement.
