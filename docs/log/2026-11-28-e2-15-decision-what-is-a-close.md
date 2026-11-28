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

**What.** A close is a rewrite whose valid_to differs and whose every other field but version, store_ref and the claimed provenance equals the projected item; the gate judges it at the closer's own provenance, and only the recorded item keeps the old one.

**Why.** Judging at the kept provenance would let a model close pass a rule, or `trust.protect_trusted`, that refuses the model; a re-save with the same valid_to is left out, since that is finding E14-F3's route, not a close.

**Result.** Under protect_trusted a model close of a user item is still refused under `engram/write/downgrade`; a reopen (valid_to set back to null) also keeps provenance, as it changes no content either.

**Consequence.** A close's budget trigger kind is the kept kind; a close changes no count, so no eviction follows from it.
