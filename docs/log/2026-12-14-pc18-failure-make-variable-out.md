---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - Makefile
  - "make analysis-hash"
supersedes: none
---

**What.** `make analysis-hash` first took `OUT=<file>` for the hold record, and failed on every run with a PermissionError on `research/thesis/drafts`.

**Why.** The Makefile sets `OUT ?= $(ROOT)/research/thesis/drafts` for `make thesis`, so the target always passed `--out research/thesis/drafts`, a folder.

**Result.** The variable is `HOLD=` now; `make -n analysis-hash JSON=1 HOLD=...` is tested in research/tests/test_h1_pipeline.py, and the script refuses an output under research/results/.

**Consequence.** None beyond the name.
