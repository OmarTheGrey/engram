---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference-kit.ts
  - packages/core/src/diff.ts
supersedes: none
---

**What.** The sixth check also found four looser points:
- `OWN_EVENT` let `item_id` and `item.id` be any UUID.
- The kit never checked the `reworded` entries' constraints for `events` and `events[]`, so any difference was accepted.
- An eviction stayed on the timeline after its item was withheld later.
- The scope diff read a side's seq from every event the policy shows, including a withheld item's, and the comment on `visibleInLogOrder` was stale.

**Why.** A constraint written as a UUID pattern looks like a pin but pins nothing.

**Result.** A new constraint kind, `asker-item`, holds only for an id the asker may read on that side. The kit checks a reworded entry's constraint. A later withhold drops the eviction. The diff counts by the shared predicate. Each fix is caught by a plant.

**Consequence.** An id field is pinned to the asker's view, never to a format.
