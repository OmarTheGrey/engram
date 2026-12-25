---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: PC17
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_prereg.py
  - research/results/MANIFEST.md
  - docs/tasks/PC17.md
supersedes: none
---

**What.** The card names its result `research/results/gv-ablations.json`. When it was built, a MANIFEST row had to match one hypothesis's results pattern (`test_prereg.py`), and none matches `gv-`.

**Why.** The patterns are in the registration's hypothesis fields, which this card may not edit.

**Result.** The file was first filed under `h1-`, as the benchmark's manifest and the arms' cost are, for the pattern alone. Card GV46 has since given `gv-` rows a rule of their own: a row may serve no hypothesis when it is named as its config is and that config makes a registered experiment's table with its card. This one does, so it has the card's name, and no file under the first name is left.

**Consequence.** Card GV6's `gv-durability.json` passes the same rule by its proposal.
