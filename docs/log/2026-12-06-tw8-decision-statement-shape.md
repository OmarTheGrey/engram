---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW8
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/confirm.ts
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/plane/confirm.test.ts
supersedes: none
---

**What.** The statement copies the guess's class, scope, owner, words, confidence, validity window and ttl, carries no grants and no lineage, and lands active as the gate allows; a profile fact goes through card TW7's keyed write with the guess left out of its slot (`SlotConfirm`), so the slot keeps one value. The guess is retired, its provenance kept, only when the statement lands active; a statement the gate holds leaves the guess standing. A guess whose window covers no time, a retired item, and content not `inferred` are refused as no guess.

**Why.** Each choice keeps a rule that already holds: no standing share (ADR 0063 decision 11), one value per slot (card TW7), the guess's record unchanged in kind.

**Result.** Ten unit tests pass.

**Consequence.** ADR 0067 decision 1.
