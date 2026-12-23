---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/text-index.ts
  - docs/tasks/GV7.md
supersedes: none
---

**What.** The review found the fetch's cut of 1,000 applied before the read filter, ties broken by item id. Retired, expired and class-excluded items took places, and random ids made the order arbitrary rather than recent, so a one-word question matching more than 1,000 items could come back empty while active matches existed, with `complete: true` and nothing said.

**Why.** The first ordering was hits then id, written for the explanation, not for the cut.

**Result.** Fixed in part: active items first, then hits, then the latest valid_from, and the cut stated in the reason. Still open: an active item past its ttl or validity, or one whose grant's class fails, takes a place, since the filter runs after the fetch; `complete` stays true until card GV7.

**Consequence.** For card GV7: rank or filter by ttl and validity in the fetch, and set `complete` from the cut.
