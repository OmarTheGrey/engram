---
date: 2026-12-14
author: claude-orchestrator
type: change
card: PC18
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - research/analysis/freeze.py
  - research/analysis/partner.py
  - research/tests/test_freeze.py
  - "uv run pytest research/tests/test_analysis.py research/tests/test_h2_coprimary.py research/tests/test_residual_leaks.py research/tests/test_h4_table.py"
supersedes: none
---

**What.** The review's five points closed: the freeze manifest and its milestone (`make analysis-hash`, `make analysis-freeze`, `--no-freeze`, `--deviation`); partner p-values read from committed results; H1 undecided with MEM-INV-Bench missing on the thesis path, the confirmatory reading unchanged; a no-verdict session excluded from H2's answer rate too and counted; H2's bound test against hand-derived 0.06 and 0.08; open choices labelled.

**Why.** The freeze was escapable and blocked the tag; the rest followed the registration's words.

**Result.** Tests seen failing first, then passing. Pilot-run code edited: none in this pass. Registered bytes: no MANIFEST row moved.

**Consequence.** The tag can record a hold no config can remove.
