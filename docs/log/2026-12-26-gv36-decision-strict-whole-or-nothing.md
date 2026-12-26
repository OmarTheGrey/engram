---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV36
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/strict.ts
  - packages/gateway/test/strict.test.ts
  - docs/decisions/0074-the-gateway.md
supersedes: docs/log/2026-12-26-gv36-decision-strict-two-boundaries.md
---

**What.** `strict` gives the model's whole reply, byte for byte, when every piece of it cites a released item, and otherwise one sentence saying it was withheld.

**Why.** Decided by the orchestrating session on the second review's proposal: it closes every way a part can mislead, needs no guess about where a sentence certainly ends, and cost one of that review's 22 replies.

**Result.** Built. The metadata says why a reply was withheld. A waiting comment is sent every ten seconds on a timer until the reply ends. Cards GV16 and GV17 each have a line on what changes for them.

**Consequence.** `strict` does not stream, and one uncited remark withholds a whole answer: it is for short answers from a model told to cite every sentence.
