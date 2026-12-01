---
date: 2026-12-01
author: claude-agent
type: change
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_design.py
  - research/configs/pilot-design.json
  - research/tests/test_pilot_design.py
  - research/results/h1-pilot-design.json
  - research/configs/pilot-h1.json
supersedes: none
---

**What.** `research/scripts/pilot_design.py` sizes the five pilots of ADR 0054 from `research/configs/pilot-design.json` into `research/results/h1-pilot-design.json`, and with `--write-configs` writes the pilots' runner configs and suites (`research/configs/pilot-h1.json` to `pilot-h4.json` and their members, twelve files) from their registered bases.

**Why.** Card PC3: no size may be typed by hand, and a sample fixed after seeing output is not a sample.

**Result.** Each draw is a prefix of one seeded, stratified order; each size is the longest prefix whose high estimate fits its share, priced by the registered cost model at the roster's billed prices. 255 tests pass (`uv run pytest research/tests/test_pilot_design.py`); the configs count with `make run ... COUNT=1`.

**Consequence.** Cards PC5 to PC8 run the committed configs; H5's harness card names the drawn tasks.
