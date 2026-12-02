---
date: 2026-12-01
author: claude-agent
type: change
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/erasure-gaps.test.ts
  - packages/adapters/test/mem0/sealed.test.ts
  - packages/adapters/test/letta/sealed.test.ts
  - packages/bench/test/residue/check.test.ts
supersedes: none
---

**What.** Seven mutants, one at a time, each run against the tests that should kill it.

**Why.** The testing convention asks each key test to be mutation-checked.

**Result.** Killed, all seven: the purge flag removed (8 erasure-gaps tests fail); both `owed` guards removed (2 fail); the sealed-record purge removed (1 Mem0 test); Mem0's ranking removed (1); the sealed-history report line removed (1 Letta test); the wrapper writing unsealed (4 Mem0 and Letta tests); Letta's seal removed from the residue check (1). Either `owed` guard alone survives: the projected item holds both the id and the ref in the test, so each guard covers the other there.

**Consequence.** Nothing; the single guards are kept as defence in depth.
