---
date: 2026-12-01
author: claude-agent
type: decision
card: X23
chapter: evaluation
pillar: research
hypothesis: H4
evidence:
  - research/configs/claims.json
  - docs/research/claims.md
  - research/results/h4-request-identity.json
supersedes: none
---

**What.** The claims ledger's `h4-stores` moves from not shown to measured model-free, its evidence the new row (`row-request-identity`), its wording naming the configuration measured; the novelty sentence now counts one condition not shown, not two; phrasings BP05, BP06 and BP14 give reasons that say the check is built.

**Why.** The ledger said the claim moves when X23's row lands, and the coordinator named the tier. Card X19's row is filed under shown on scripted models because part of its store contents comes from cassettes; here the scripted model only drives a fixed list of tool calls, identical on every store, and what is measured is the bytes the plane puts in each request. No model is called.

**Result.** `make claims-ledger CHECK=1`: current. The evidence note states the scripted driver.

**Consequence.** Read as X19's case, the claim would drop to shown on scripted models, still above not shown.
