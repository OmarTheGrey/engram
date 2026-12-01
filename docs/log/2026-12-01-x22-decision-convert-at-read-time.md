---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/spend-cap.ts
  - packages/runner/test/spend-cap.test.ts
supersedes: none
---

**What.** A call of a model with no ratio at its endpoint is recorded with its model, endpoint, tokens and cost and `billed_usd` null, and converted whenever a ledger is read, from the current `research/configs/spend-ratios.json`. A capped run refuses while any such call still has no ratio, naming the model and endpoint and saying that adding the ratio clears it; a run with no cap counts it at 0 and never refuses for it. `make spend` converts the same way and lists the rest.

**Why.** Verification finding N1: with the default root, one uncapped live run of a model PC2 has not priced yet stopped every later live run on the machine, and recording the ratio afterwards did not help.

**Result.** One test in spend-cap.test.ts covers all three.

**Consequence.** Recording a missing ratio is the whole remedy.
