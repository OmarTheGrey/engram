---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
supersedes: none
---

**What.** The focused re-review's probe: `research/scripts/analysis/__init__.py`, pointing `__path__` at `research/analysis` and able to patch `freeze_record`, ran under the real command (`python research/scripts/h1_table.py`), outside the manifest, the combined hash unmoved. A `research/scripts/numpy.py` or `json.py` would escape the same way.

**Why.** Run as a script, Python searches the script's own folder first for every import; the walker resolved top-level imports only under `research/`, and the graph test imported `scripts.h1_table` from `research/`, where that folder is not first.

**Result.** The walker resolves a script's imports in its folder first; the graph test runs each script as the Makefile does, reading `sys.modules` at exit; a shadowing file or package is refused by name. Five tests, failing on the old code.

**Consequence.** The manifest and the real command agree on what runs.
