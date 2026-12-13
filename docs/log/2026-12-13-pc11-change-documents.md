---
date: 2026-12-13
author: claude-agent
type: change
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - docs/roadmap.md
  - docs/tasks/prereg-v1-plan.md
  - research/configs/claims.json
supersedes: none
---

**What.** The pre-registration, ADR 0054, the roadmap, the runbook, cards PC5 to PC9, README, AGENTS.md and the claims ledger's config say what card PC11 changed.

**Why.** The lead's amendment of 2026-12-13 is written as an amendment, never an edit of a registered field it does not change.

**Result.** The pre-registration gains the lead's amendment in the pilot programme, the pilots' models in Models, a new roster table, sizes, budget, the last stage, amendments under H1, H2 and H4, proposal P7 (the new judge's agreement check) and a version row; ADR 0054 an amendment of 2026-12-13; each card PC5 to PC9 a dated note; `ENGRAM_SPEND_CAP_USD=99.23` wherever the cap is written. `make results-register`, `make results-page` and `make claims-ledger` regenerate.

**Consequence.** Card PC12 sets the gates' dates and order.
