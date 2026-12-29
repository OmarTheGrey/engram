---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV71
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** Erasure receipts issued under shredding before this card said more than was so: they named no window for the purge, though it had one.

**Why.** A receipt reads the store's capability `atomic_conditional_delete`, and names a window only when it is false. The opener's wrapper passed the capability on and dropped the method it speaks of.

**Result.** The conformance suite holds an adapter that claims the capability to having the method, but runs over the stores and the sealing wrappers of the adapters package, not over the opener's wrapper.

**Consequence.** Receipts from now on are right as they stand, and an earlier one recomputes unchanged. What an earlier one left unsaid is this window: an outside edit under an erased id, made between two store calls of a later adoption, could be deleted with the record. No erased content was kept by it.
