---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - research/tests/test_consolidate.py
  - docs/log/2026-12-09-tw19-measurement-erasure-residue.md
  - "make test-e2e"
supersedes: none
---

**What.** Two gates failed once. The research tests refused the residue measurement entry: a measurement names its config under `research/configs/`, and its evidence named only the commands. And `make test-e2e` passed all 145 tests but exited 1, as embedded Postgres's temporary data folder could not be removed at teardown (EBUSY, Windows).

**Why.** The entry's evidence list was written from the commands alone; the second is a file lock on Windows at process teardown while other builders ran.

**Result.** Both configs added to the entry's evidence: `test_consolidate.py` passes (12 tests). `make test-e2e` rerun alone: 145 tests, exit 0.

**Consequence.** None.
