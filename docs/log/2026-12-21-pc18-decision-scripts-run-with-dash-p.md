---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: none
evidence:
  - Makefile
  - research/analysis/freeze.py
  - research/tests/conftest.py
  - research/tests/test_freeze.py
supersedes: none
---

**What.** Every make target and documented command running a covered script runs it as `uv run python -P research/scripts/<x>.py` (safe_path, Python 3.11 on; the environment is 3.12); `freeze_record`, `write_milestone` and the hash command refuse by name (`UnsafePath`) without `sys.flags.safe_path`. The shadow refusal stays, widened.

**Why.** The orchestrating session's decision: close the class rather than enumerate it. `-P` keeps the script's folder off the path; `scripts.results_io` still resolves through `research/`.

**Result.** The tests read the flag through `analysis.freeze._safe_path`, which `research/tests/conftest.py` sets for the in-process tests, since pytest runs without `-P`; the refusal is tested with it unset, and the scripts themselves run under `-P` in subprocesses.

**Consequence.** A run without `-P` produces no frozen or thesis result.
