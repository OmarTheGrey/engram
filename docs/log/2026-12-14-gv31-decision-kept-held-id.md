---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** Kept on the declared list: a write, and a write's check, under an id only the other log holds. `checkWrite`'s `decision`, `reason` and `policy_id`, and the whole answer of `write`, limited to such a request (`when: hidden-id`).

**Why.** The write gate decides against the item held under the id (engram/write/membership, or engram/write/erased after an offboarding) where a new id is written, so the decision itself moves. Every other route the kit asks under a hidden id answers alike, as ADR 0047's decision 2 asks. The ids are UUIDv7s no answer names, so the asker learns this only by guessing one.

**Result.** The kit sends that write last, since it lands in L1 alone; report mode uses both entries in every run with a hidden item.

**Consequence.** Making a write under a held id answer as a new one would change a decision; out of scope.
