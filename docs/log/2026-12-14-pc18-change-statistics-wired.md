---
date: 2026-12-14
author: claude-orchestrator
type: change
card: PC18
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - research/analysis/registered.py
  - research/analysis/h1.py
  - research/analysis/h2.py
  - research/analysis/h4.py
  - research/analysis/residual.py
  - research/analysis/freeze.py
  - "uv run pytest research/tests/test_analysis.py research/tests/test_h2_coprimary.py research/tests/test_residual_leaks.py research/tests/test_h4_table.py"
supersedes: none
---

**What.** H1's, H2's and H4's tables and E8 wired to the registered statistics: every rate and difference by its cluster-level bound, the envelope beside it, item-level intervals labelled, the guard at 30, the grid note and wording rule as fields; p-values from the cluster sign-flip test with its limit as output; Holm over H1, H2 and H4; H2's co-primary; the analysis hash and its hold; the converter's episode, family, expected action, rule verdict and scenario.

**Why.** The `prereg-interim` tag hashes code that must hold the registered analysis.

**Result.** The acceptance command's 129 tests, two fixture and make-chain tests and four converter tests pass. Pilot-run code edited: packages/runner/src/research/h1-sessions.ts and scripts/h1-sessions.ts (additive fields only). Registered bytes: the confirmatory table's tests unchanged and passing; no MANIFEST row moved (`make test-repro`); the 14 runner fixtures and the GateMem bench replayed (the gates' tails in the pull request).

**Consequence.** The tag can be taken.
