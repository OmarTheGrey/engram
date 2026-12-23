---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/chain.ts
  - packages/server/src/disclosure.ts
supersedes: none
---

**What.** The stored stub keeps its leaf; a reader is shown `rolled up into rollup N; its reason and explanations are in the rollup file`, with no leaf. The explain route's `rolled_up.sha256` is declared in GV31's list as kept, constrained to a 64-hex digest.

**Why.** Dropping the leaf from the stub would change chain version 3's format and the verifier, which reads the leaf from the stub; the review recommended the smaller fix. The file's digest differs between logs that agree on what the asker reads, but it cannot be rebuilt without the operator's key and other actors' reads, and the operator needs it to find the file, so it is kept rather than removed under the option.

**Result.** Chain, verifier and registered bytes unchanged.

**Consequence.** Removing the digest under the option stays possible later if a use for it is found.
