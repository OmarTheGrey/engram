---
date: 2026-12-01
author: claude-agent
type: finding
card: PC3
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/configs/pilot-design.json
  - research/configs/claims.json
supersedes: none
---

**What.** The plan's high estimate rests on preconditions now written into each pilot's `preconditions` and the claim's limits (review finding PC3-S5).

**Why.** The high allows 1,024 reasoning tokens a call on M1, assuming wafer/us honours reasoning off, and prices H5's simulator without reasoning, assuming the harness card sends effort none, since tau2 reaches it outside pi-ai.

**Result.** `sensitivities` in the row: M1 ignoring reasoning off gives 636.30 high (H1 251.69); the simulator reasoning gives 268.88 (H5 79.61); the cost table's 1.25 factor gives 311.77. The cumulative caps stop each pilot at its own cap either way.

**Consequence.** Card PC5 reads the smoke run's ledger for M1's reasoning tokens before H1's sessions; the harness card sends the simulator effort none.
