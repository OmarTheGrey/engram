---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/tests/test_prereg.py
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The design row is `research/results/h1-pilot-design.json` with `"hypothesis": "none"` in its body, where the card names `research/results/pilot-design.json`.

**Why.** `test_prereg.py` requires every results file to start with a hypothesis prefix; the row spans H1 to H5, and `h1-` is the first, as `h1-crosswalk.json` was filed.

**Result.** The config keeps the card's name, `research/configs/pilot-design.json`; the register files the row under not tied to one hypothesis, status cost estimate.

**Consequence.** None for the pilots; a reader finds it under `h1-`.
