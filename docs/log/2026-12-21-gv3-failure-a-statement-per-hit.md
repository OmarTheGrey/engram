---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/items.ts
  - packages/core/test/bench/count.test.ts
supersedes: none
---

**What.** The first form of reading bodies on demand asked one statement per store hit: matching's divergence check called the reach's hash of each hit, and each hash read its one body. The suite's read went from 30 statements to 32 and prepared 23, and the bodies read at the snapshot were read again under the lock for the candidates.

**Why.** A lookup per item where the hits are known together.

**Result.** Matching now reads the hits' contents in one statement before it hashes them, and bodies read whole at the snapshot that no event named since are reused under the lock. The read asks 23 statements and reads ten bodies; `count.test.ts` pins both.

**Consequence.** None.
