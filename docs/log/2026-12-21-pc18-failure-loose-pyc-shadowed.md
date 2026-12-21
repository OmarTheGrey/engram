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

**What.** Probe P2: a loose `research/scripts/analysis.pyc` loaded as `analysis` under the real command, unrefused, the combined hash unchanged.

**Why.** The shadow check looked only for `<name>.py` and `<name>/`; Python also loads a sourceless `.pyc` beside the source, and `.pyw`, `.pyd` and extension modules (`.so`).

**Result.** Under `python -P` the folder is not on the path, so the `.pyc` never loads; in depth, any file in a covered script's folder with a suffix of `.py`, `.pyc`, `.pyw`, `.pyd` or `.so` (an extension module by the first part of its name), or any folder, whose stem is an importable module is refused by name. Rerun on a temporary clone: with `-P` refused by name and never loaded. Seven planted forms tested.

**Consequence.** No file form escapes by its suffix.
