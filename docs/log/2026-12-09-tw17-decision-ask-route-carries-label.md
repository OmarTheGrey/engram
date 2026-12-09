---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW17
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/server/src/routes.ts
  - sdk/openapi.json
supersedes: none
---

**What.** `POST /twin/ask` answers, beside the evidence, `answer`: card TW15's evidence answer, its label, text and stamp, or the labelled refusal.

**Why.** Card TW17 owns the route change that carries TW15's label (round 3's addendum), and card TW43 rebases onto it. A field beside the evidence leaves every existing reader of `evidence` as it was; the whole answer, not the label alone, gives a screen the stamp too.

**Result.** `twin_ask` leads its text with the label and adds the label and the stamp to its structured content; `engram twin ask` prints the label first. The label names the person by id without `person:`, so the refusal still names no more than the asker typed.

**Consequence.** Card TW43 reads `answer.label` and `answer.stamp` from the route.
