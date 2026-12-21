---
date: 2026-12-21
author: claude-orchestrator
type: change
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
  - Makefile
  - "uv run pytest research/tests/test_analysis.py research/tests/test_h2_coprimary.py research/tests/test_residual_leaks.py research/tests/test_h4_table.py"
supersedes: none
---

**What.** The short independent check's points, all closed: P1 (a planted `gettext.py`) and P2 (a loose `analysis.pyc`) by running every covered script with `python -P`, the freeze refusing without it and the shadow refusal widened to every importable stem and module suffix; declared input parts compared whole; single quotes read; a deviation of a deleted file accepted when the milestone lists it. Rebased on origin/post-dogfood 7f1f647e3 (GV3).

**Why.** The third pass enumerated names; the flag closes the class.

**Result.** Tests seen failing, then passing; P1 and P2 rerun on a temporary clone: with `-P` neither runs, both refused by name. Pilot-run code edited: none. Registered bytes: no runner, bench or core file changed; test-repro stays backlogged.

**Consequence.** Nothing frozen is computed in a process whose path a planted file can lead.
