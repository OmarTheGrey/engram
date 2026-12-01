---
date: 2026-12-01
author: claude-agent
type: milestone
card: PC4
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/configs/claims.json
  - research/scripts/claims_ledger.py
  - research/tests/test_claims_ledger.py
  - docs/research/claims.md
  - "make claims-ledger CHECK=1"
supersedes: none
---

**What.** `make claims-ledger` writes `docs/research/claims.md` from `research/configs/claims.json`: every claim the thesis and the READMEs make, with its evidence tier (ADR 0054, decision 3), its evidence and the strongest wording that tier allows.

**Why.** The lead's aim is a project proven in its entirety; that is checkable only when each claim is tied to its evidence and no sentence says more than its tier.

**Result.** 48 claims: 2 proved or model-checked (the Cedar export's properties, modulo grants; the Quint model to depth 4), 26 measured model-free, 8 shown on scripted models, none at pilot size, 12 not shown (H1 to H5's behaviour among them). Every MANIFEST row backs a claim and hashes. `uv run pytest research/tests/test_claims_ledger.py`: 35 passed; removing the status ceiling fails the pilot-row test, removing the weakest-evidence rule fails two cases.

**Consequence.** Cards PC5 to PC9 move their claim to pilot size with their pilot row.
