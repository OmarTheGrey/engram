---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV34
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/clearance.ts
  - packages/core/src/plane/guard.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/audience.test.ts
supersedes: none
---

**What.** Four choices. The item's owner never lowers its clearance, as card GV10's owner exception says. A member with the asker's id is the asker and is left out, so an empty audience or one naming only the asker is card GV1's guard byte for byte (no clause, no digest). An excluded item is out of reach, as a withheld one is: not a candidate, not in `filtered`, no place in the text index's fetch. At most 1,000 members (`GUARD_AUDIENCE_MAX`), a large channel.

**Why.** The owner reads its own item whatever the audience; counting excluded items in `filtered` would tell the asker that a hidden item exists (pair R18's reasoning). The bound keeps the check, one judgement per member, bounded.

**Result.** The audience is a predicate in the withhold's shape, so the reach's statements are unchanged: no new `GUARD_PATH` entry.

**Consequence.** Status, ttl and validity stay the asker's read filter's.
