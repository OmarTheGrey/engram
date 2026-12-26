---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: PC17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - packages/core/src/plane/batch.ts
supersedes: none
---

**What.** Card GV2's harness counted statements through a handle that did not forward the log's read snapshot, so a batch (card GV6) served by the harness would have been decided again under the lock, every time, and timed as if it had no snapshot.

**Why.** The handle was written before card GV6 added the snapshot, which a wrapper must forward; no harness run had used the batch yet.

**Result.** The handle forwards it. No committed figure moves: card GV2's table is not taken, and its runs use no batch.

**Consequence.** Card GV6's durability table and this card's batched arms measure the path that ships.
