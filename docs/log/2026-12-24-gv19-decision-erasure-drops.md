---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/src/residue.ts
  - packages/core/test/unit/log/snapshot.test.ts
supersedes: none
---

**What.** An offboarding that erases or redacts deletes every snapshot in its transaction; the residue check reads `projection_snapshots` decompressed, in the projection tier.

**Why.** A snapshot holds the erased items as the projection held them (in the clear under redaction). Redacting it in place would break its chained digest, so it could never load again anyway; deleting all is simpler and provably complete. Dropping only some needs decompressing each.

**Result.** The residue test finds the canary in a snapshot before the offboarding and nothing after; without the drop it fails (red check). SQLite pages of the deleted rows are reached by `engram erase --reclaim`, as other erased rows.

**Consequence.** After an erasure the next open replays every event until the next cut writes a snapshot.
