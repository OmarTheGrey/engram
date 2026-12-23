---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/guard-candidates.test.ts
  - packages/server/src/contract.ts
supersedes: none
---

**What.** A guard's candidates are matched to items as stored, in either case: one id in two spellings counts once (its first spelling kept), each proposal is sought in its own spelling, in lower case and in upper case (keys of the one primary-key seek), and an item answers the proposal its id equals without regard to case.

**Why.** Card GV40's final review, point 1, offered lower-casing or refusing the spelling. Id accepts either case and the plane keeps a caller's id as given, so an item may be stored in upper case; lower-casing the candidates, this card's first fix, lost such an item (its review's blocking finding 1). Refusing would fail a retriever's whole call over a spelling.

**Result.** guard-candidates.test.ts covers both spellings of an item stored in either case, on SQLite and embedded Postgres. An id stored in mixed case is reached only by its own spelling.

**Consequence.** No registered config sends candidates.
