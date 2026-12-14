---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC13
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/cluster.py
  - research/analysis/holm.py
supersedes: none
---

**What.** The cluster bootstrap and `holm_thesis` live in `research/analysis/`, beside the registered bootstrap, Holm and Wilson, not in `research/scripts/`.

**Why.** The pre-registration's Statistics section says the analysis code is `research/analysis/`, executable, and the `prereg-interim` tag records the sha256 of `research/analysis/` and the scripts that turn rows into tables; a registered statistic kept elsewhere would contradict the text that registers it and could fall outside the hash. The brief named `research/scripts/` for the analysis code; the tests are under `research/tests/` as it asked.

**Result.** One module, `research/analysis/cluster.py`, exported from the package, tested in `research/tests/test_cluster.py`; Holm over three beside Holm over five in `research/analysis/holm.py`.

**Consequence.** Card PC18 wires the tables to them.
