---
date: 2026-12-13
author: claude-orchestrator
type: change
card: PC12
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/claims_ledger.py
  - research/scripts/results_register.py
  - research/scripts/results_page.py
  - research/configs/claims.json
  - research/tests/test_interim_tier.py
  - docs/research/claims.md
supersedes: none
---

**What.** A seventh evidence tier, shown at interim size on a free endpoint, below shown at pilot size; a register status `interim` whose ceiling is that tier; and a section of its own in the claims ledger, the results register and the results page.

**Why.** Card PC12, step 3: an interim result is a real result of its own class, and its models are not the paid runs', so it may back nothing above its tier and is never pooled with a paid row.

**Result.** The ledger refuses an interim row backing a pilot claim and an interim claim with no interim row; the register and the page refuse an interim row serving no hypothesis, and the page one without a title. The ledger, register and page are regenerated; no MANIFEST row moves.

**Consequence.** Each interim run's pull request adds its row with status `interim`.
