---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/core/src/log/projection-verify.ts
supersedes: none
---

**What.** When the projection's head row is missing, `rebuild()` keys digests under the log's first digest key, as `engram log verify --projection` rebuilds its reference copy; with a head row it keeps the head's key as before.

**Why.** A lost projection lost its key too, so a rebuild wrote plain digests that the verify then named as different, and a keyed snapshot was refused for the key alone.

**Result.** Only a log whose head row is gone rebuilds differently; every other log as before.

**Consequence.** A restore without the projection tables comes back keyed and verifiable.
