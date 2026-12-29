---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/guard-hits.test.ts
  - packages/core/test/unit/plane/guard-hits-work.test.ts
supersedes: none
---

**What.** Five of seventeen faults planted in the new path were first missed by its own property.

**Why.** The property compares the guard with the one before the card over random logs, and it had never met four things: a hit withheld from a member of another person's scope, a withhold by facet, sealed items under an audience, and an item past its validity end.

**Result.** The facet names were not real ones, so both guards refused them alike, and a generator option gave every item an open end. No fault was in the source. With the generator mended, a direct test added and each case counted, all seventeen are caught.

**Consequence.** The property fails when a run meets none of any case it claims, so a blind spot of this kind now shows.
