---
date: 2026-12-01
author: claude-agent
type: change
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/claims.json
  - docs/research/claims.md
  - "make claims-ledger CHECK=1"
supersedes: docs/log/2026-12-01-pc3-finding-no-claims-ledger.md
---

**What.** Card PC4's ledger, merged into this branch from main (#188), gains the evidence `row-pilot-design` and the claim `pilot-design` at tier shown on scripted models.

**Why.** Every MANIFEST row needs a claim once the ledger exists; the design's costs read the scripted runs' session shapes through the cost rows, as the other cost estimates do.

**Result.** The claim says the samples and sizes are fixed by a script before any live call and that the planned pilots are estimated under the ceiling, worded as an estimate, not a bill, with H5's conditional status as its limit. `make claims-ledger CHECK=1` and `make lint-docs` pass.

**Consequence.** Cards PC5 to PC9 move their own claims to shown at pilot size; this one stays an estimate.
