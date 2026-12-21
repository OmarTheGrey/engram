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

**What.** The short independent check's probe P1: a planted `research/scripts/gettext.py`, which argparse imports, ran under the real command, unrefused, the combined hash unchanged.

**Why.** The third pass refused only names the covered code imports directly, but a script's folder comes first for every import in the process, the standard library's and installed packages' included; enumerating names cannot close that.

**Result.** The scripts run with `python -P`, so the folder is never on the path; the freeze refuses without it; any file or folder there whose stem is an importable module is refused. Rerun on a temporary clone: with `-P` the planted file never runs and is refused by name; without it the run is refused (`UnsafePath`) after the planted code has run, writing no result. Tests: the planted files load without `-P` and not with it; refusal by name.

**Consequence.** The class is closed by the interpreter flag.
