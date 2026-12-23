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
  - packages/core/test/unit/plane/guard-candidates.test.ts
  - packages/server/src/contract.ts
supersedes: none
---

**What.** A guard's candidates are lower-cased before the duplicates go, so one id in two spellings counts once and an upper-case spelling reaches its item, as the lower-case one does.

**Why.** Card GV40's final review, point 1, offered two fixes: lower-case, or refuse the spelling. An item id is a UUID, whose hex digits RFC 9562 reads in either case; the plane mints lower case, and the files adapter refuses an upper-case key. A retriever's index may have upper-cased it. Refusing would fail its whole call over a spelling; keeping the first spelling would drop a matching item. A read by id still answers an upper-case id as unknown: only the guard's candidates, which come from another system, are normalised.

**Result.** guard-candidates.test.ts shows both spellings answer alike and count once; the contract says so and marks the items `format: uuid`.

**Consequence.** No registered decision moves: no registered config sends candidates.
