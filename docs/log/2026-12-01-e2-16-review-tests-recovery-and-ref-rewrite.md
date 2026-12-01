---
date: 2026-12-01
author: claude-agent
type: change
card: E2.16
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/cross-handle-verify.test.ts
  - packages/core/test/property/invariants.test.ts
  - "ENGRAM_INVARIANTS=1 pnpm exec vitest run test/property/invariants.test.ts -t \"content guards on\""
supersedes: none
---

**What.** Two tests the review asked for. First, a stale writer whose bytes an adoption on another handle denied (under a stricter policy) and retracted, with a digest key on both, withdraws that adoption (E2.16-3). Second, invariant 2's guard test now draws a rewrite with the same content under another ref over an active version, and requires such a judged case (E2.16-4).

**Why.** Dropping the key from the stale writer's hash in `commit.ts` survived every test, and so did dropping the ref from the guard's rewrite rule, bar one unit test.

**Result.** No test reached the deny-then-retract recovery path before, with or without a key. Mutations: the recovery without the key fails the new test (no withdrawal); the rewrite rule without the ref fails the property ("the oracle forbids it, and it landed").

**Consequence.** Both paths are pinned.
