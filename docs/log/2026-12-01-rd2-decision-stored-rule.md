---
date: 2026-12-01
author: claude-agent
type: decision
card: RD2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/policy/evaluate.ts
supersedes: none
---

**What.** The erased-id refusal to a non-member is decided in core and stored as such (`engram/write/membership` in the event), not narrowed only in what is shown.

**Why.** The opaque refusal of a held id already stores the membership rule (finding N3, RV7-R5), so the two refusals stay alike in the log as in every answer, and the pi extension, which mirrors raw events, needs nothing more.

**Result.** No registered config offboards, so no registered run makes such a write; the Quint trace replay matched with no change.

**Consequence.** An audit reading only the event sees the membership rule; under the item's own id the erasure stays in the log, joinable by id. A lineage refusal stores no ancestor, so the log cannot tell it from a held-id refusal (review RD2-9). If wrong, an audit of attempts to reuse erased content misses non-members'.
