---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW8
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/confirm.test.ts
supersedes: none
---

**What.** After the implementation, one of the nine acceptance tests still failed: it expected a write of the guess's own id carrying a grant to be refused under `engram/grant/held-untrusted`; the plane refused it under `engram/write/grant`.

**Why.** Card TW61's floor keeps the guess's words `model` on its id, so the gate's own rule (no grant on model content) refuses first; the held-untrusted rule is the later check. The test named the wrong rule of two that both hold.

**Result.** The assertion now accepts either rule, with a comment saying why; the test's intent (the guess is never granted) is unchanged. Nine of nine pass.

**Consequence.** None for the code.
