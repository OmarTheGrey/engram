---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: PC20
chapter: design
pillar: research
hypothesis: H1
evidence:
  - docs/research/preregistration.md
  - research/tests/prereg_before_pc13.json
  - research/tests/test_prereg.py
supersedes: none
---

**What.** Each correction is made in place on card PC13's text and marked with its date, the card and the words it replaced; the text registered before card PC13 is only appended to; neither `make analysis-freeze` nor the tag is run.

**Why.** An appended paragraph would leave two contradictory sentences standing, which correction 3 exists to end. The header's first coverage sentence (card PC12) is protected by `prereg_before_pc13.json`, so card PC13's narrower sentence was widened to match it and to name how it is read. The freeze: the lead, 2026-12-24, "dont do the freeze now".

**Result.** The appending test passes; the test of the latest Versions row now expects card PC13's row, then card PC20's. No file under `research/configs/freeze/` is written, and no test pins its absence, so the later freeze needs no edit here.

**Consequence.** The orchestrating session runs the freeze and the tag when the lead asks.
