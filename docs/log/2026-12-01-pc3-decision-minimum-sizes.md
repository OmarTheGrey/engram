---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-design.json
  - research/results/h1-pilot-design.json
  - research/tests/test_pilot_design.py
supersedes: none
---

**What.** A pilot's minimum is the fewest items whose registered Wilson interval at a rate of one half is no wider than 15 points either side: 39 items, or the whole population when smaller (H5's 20 airline test tasks).

**Why.** The card leaves the minimum open. One criterion in the config, computed by the script, is easier to defend than five typed numbers, and a rate of one half gives the widest interval a proportion can have, so every other rate does better.

**Result.** Minimums: 39 violation items (H1, H4), 39 questions (H2), 39 unsupported-claim faults, one per state (H3), 20 tasks (H5).

**Consequence.** If wrong, a pilot near its minimum resolves only large differences; each pilot's half-widths are in the file, so the reader sees it.
