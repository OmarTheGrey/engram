---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - research/scripts/consolidate_log.py
  - research/tests/test_consolidate.py
  - docs/log/2026-12-05-tw40-measurement-rows-fix-pass.md
supersedes: none
---

**What.** The research tests failed once at the gates: the log did not consolidate (`test_the_repository_log_consolidates`).

**Why.** The fix pass's measurement entry for the unmoved rows named only the MANIFEST, and the residue entry named the shred row's results file without its config; a measurement entry must name each results file with its own config.

**Result.** Both entries now name every results file and config they report on; the results register was regenerated, and `uv run pytest research/tests -q` passes, 1,311 tests.

**Consequence.** None.
