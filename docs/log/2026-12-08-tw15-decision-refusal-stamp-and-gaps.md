---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW15
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/tag/test/twin-answer.test.ts
supersedes: none
---

**What.** A refusal names no model, cites nothing, lists no gap and no conflict, whatever produced it, the stamp builder refusing a generated or citing refusal; and a gap loses any bracketed id outside the cited evidence.

**Why.** A refusal turned from an uncited model answer would otherwise name the model, and the asker would learn that the read returned something, against ADR 0063 decision 8. GBrain's gaps are free text; one built from a refused question must name nothing withheld (the card's step 6), and the model never saw what was withheld, so an empty list is exact.

**Result.** Six refusal reasons give one answer once the read id is neutral, and a refused ask's answer holds no withheld id or content (`packages/tag/test/twin-answer.test.ts`).

**Consequence.** Card TW17's recorded answer of a refusal carries no model text.
