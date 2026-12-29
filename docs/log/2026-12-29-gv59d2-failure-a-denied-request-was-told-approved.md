---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/approval-moves.test.ts
  - packages/core/src/plane/request-events.ts
  - packages/core/test/property/request-events.test.ts
supersedes: none
---

**What.** A request that had been denied was shown as approved.

**Why.** An item left the team under the same version number, and a rewrite where it went denied its request. Another item naming it as its source was approved in the team later. The list read what happened elsewhere only for requests that still seemed to wait, and this one seemed closed.

**Result.** Whenever an item left with its request open, its events are read up to the one that closed it, whatever a first look says. The same fault had made a closed request name the wrong event, which the next change's own test found.

**Consequence.** A property from the review now holds the read to the queue of every event, for every set of scopes, over events no plane would write in a row.
