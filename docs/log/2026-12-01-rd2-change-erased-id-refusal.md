---
date: 2026-12-01
author: claude-agent
type: change
card: RD2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/test/counterexamples/refusal-disclosure.test.ts
  - packages/core/test/unit/plane/erasure-gaps.test.ts
  - packages/core/test/unit/plane/cross-handle.test.ts
  - packages/core/test/unit/plane/cross-handle-verify.test.ts
supersedes: docs/log/2026-11-28-e8-16-finding-erased-rule-id.md
---

**What.** A write or a check under an id an offboarding erased or swept, by an actor who is no member of the scope it was taken out of, is refused under `engram/write/membership` with the reason a held id gets; a member keeps `engram/write/erased` and the named reason.

**Why.** The rule id told a non-member that the id was an offboarded person's (card E8.16's finding, and E1.7's for swept ids).

**Result.** `refusal-disclosure.test.ts`: mallory's write and check under the erased id equal, field for field but the id, hers under sam's held id; hr, a member, is still told of the erasure. Four existing tests that pinned the old rule for a non-member now pin the new one (erasure-gaps, cross-handle, cross-handle-verify Q2d and V4-4). The Quint trace replay passed unchanged.

**Consequence.** ADR 0007 gains a dated amendment. The leak suite's erased canary answers a non-member as a held one does.
