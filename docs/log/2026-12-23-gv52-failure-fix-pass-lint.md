---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/chain.test.ts
  - packages/core/test/unit/plane/guard-candidates.test.ts
supersedes: none
---

**What.** `make lint` failed twice in the fix pass: biome's formatter on the new case of guard-candidates.test.ts, then tsc on chain.test.ts's tamper case, whose `_sealed_label` is no field of MemoryItem (a cast through `unknown` was needed). Vitest strips types, so both tests had passed.

**Why.** The tests were run before the type check.

**Result.** Both fixed; `make lint` exits 0 and both files pass.

**Consequence.** `make lint` runs before a fix pass is called done.
