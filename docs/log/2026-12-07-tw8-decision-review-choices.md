---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW8
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/confirm.ts
  - packages/core/test/unit/plane/confirm-review.test.ts
  - docs/decisions/0067-the-person-confirms.md
supersedes: none
---

**What.** Three choices the review left open. `asked` on a call that is not delegated is refused (`InvalidCallError`, 400), not ignored. A statement id held by an item the actor may not read goes to the gate and is answered as `Plane.write` answers a held id (`engram/write/membership`); one it may read stays a usage error; the leak suite probes `id` under every canary id. A guess whose window has ended is confirmed with its window as it ended.

**Why.** A false claim is better refused than dropped silently; the id answer then tells nothing a write does not already tell, a pinned characterisation; a person may state what held in the past, and the window is the guess's claim about the world.

**Result.** Each pinned by a test (core, server, leak suite).

**Consequence.** ADR 0067, decisions 1, 2, 5 and 6, as amended in the fix pass.
