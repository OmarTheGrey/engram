---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/twin-answer.ts
supersedes: none
---

**What.** A facet mark holds an answer whose ask's evidence holds a fact of that facet, not only one that cites it. The one refusal is never held.

**Why.** Prose may speak of any item of its evidence: a sentence that cites nothing is kept, marked as inference. Holding on citations alone would let such a sentence about a marked facet leave unreviewed. The refusal carries nothing of the evidence.

**Result.** Kim's answer citing a project fact is held when her evidence also holds an expertise fact (`answer-hold.test.ts`).

**Consequence.** A person who marks a broad facet sees more answers held; clearing the mark gives them as before.
