---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - docs/research/results.md
  - research/tests/test_research_scripts.py
  - research/tests/test_results_register.py
supersedes: none
---

**What.** The research tests failed twice after the rebase onto 49cb39cc: the MANIFEST rows of `h1-leakage` and the two residue rows named commit 328ea7c8, which the rebase rewrote out of the branch's history, and the results register was stale.

**Why.** A rebase gives every branch commit a new hash; the register's conflict had been resolved by keeping the branch's side, to be regenerated after the rows, and was not.

**Result.** The three commit cells now name 92de9cb9, the commit the rows were rerun at with the same sha256; the register, the results page and the claims ledger were regenerated, and `uv run pytest research/tests -q` passes. The fix pass's entries of 2026-12-05 keep naming 328ea7c8, where those rows were first made.

**Consequence.** After a rebase the MANIFEST cells and the register are checked before the gates.
