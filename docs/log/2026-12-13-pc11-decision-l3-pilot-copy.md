---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: H3
evidence:
  - research/configs/pilot-h3-l3.json
  - research/configs/l3-pilot.json
supersedes: none
---

**What.** Card L3's variance pilot, H3's check, runs from a pilot copy, `research/configs/pilot-h3-l3.json`, on the roster's M1.

**Why.** The registered `l3-pilot.json` pins the confirmatory M1, Flash, while the design priced the check on the pilots' M1; the copy keeps the three seeds that are H3's spread.

**Result.** `check_configs` writes it as it writes the smoke run's and B1's copies, without a cap field, which the lint schema lacks (card PC8).

**Consequence.** Card PC8 runs the copy.
