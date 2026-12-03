---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - docs/decisions/0027-http-contract-client-and-inspector.md
  - docs/decisions/0057-scope-diff-as-the-timeline-at-two-points.md
supersedes: docs/log/2026-12-03-e8-10-decision-move-out-derived.md
---

**What.** A move out keeps the derivation of the earlier decision (the scope left, from the item's previous version; no logged byte changes) but no longer keeps the write's rule id: it is shown under `engram/timeline/moved-out` with a fixed reason naming the mover, the item and the scope left.

**Why.** Decided by the orchestrating session under the lead's instruction of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"), on verification finding V2-1: the write's rule id can be a content guard's verdict on the moved version (`engram/write/secret`, `/pii`, the injection screen), and for a person destination its level names the scope.

**Result.** A member of the scope left learns the item's id, the mover, the time and that it moved, nothing of where or what.

**Consequence.** ADR 0027 is amended (V2-7) and consistency row R8 added.
