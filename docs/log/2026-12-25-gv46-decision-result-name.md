---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV46
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/tests/test_prereg.py
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The results file is `gv-rls-baseline.json`, the first `gv-` row of the MANIFEST; the pre-registration test lets a `gv-` row serve no hypothesis only when its config makes a registered experiment's table, or the registration or a proposal names the file.

**Why.** The card names the file so, and proposal P11's Data field says the first `gv-` row amends that map. Filing it under `h1-` would file a measurement under a hypothesis it does not serve.

**Result.** `uv run pytest research/tests/test_prereg.py` passes with the row.

**Consequence.** Later Govern measurements (cards GV6 and GV23) need no change there.
