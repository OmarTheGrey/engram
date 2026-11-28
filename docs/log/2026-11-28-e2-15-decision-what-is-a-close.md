---
date: 2026-11-28
author: claude-agent
type: decision
card: E2.15
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
supersedes: none
---

**What.** A close is a rewrite that ends the validity window earlier (a valid_to where there was none, or an earlier one), lands at the item's own status and changes nothing else but version, store_ref and the claimed provenance; the gate judges it at the closer's provenance, and only the recorded item keeps the old one.

**Why.** Judging at the kept provenance would let a model close pass a rule, or `trust.protect_trusted`, that refuses the model; a re-save is finding E14-F3's route, not a close.

**Result.** Under protect_trusted a model close of a user item is still refused (`engram/write/downgrade`). A reopen, or a later end, makes the item valid again and is recorded at the writer's provenance (the orchestrator's decision on review finding 7): an agent's reopen of Dana's fact is recorded model; the old rule fails that test.

**Consequence.** A close changes no count, so no eviction follows from it.
