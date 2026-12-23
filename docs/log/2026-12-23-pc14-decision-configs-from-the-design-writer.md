---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: PC14
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-design.json
  - research/scripts/pilot_design.py
  - research/configs/pilot-e1-gemma-4-31b.json
  - research/results/h1-pilot-design.json
supersedes: none
---

**What.** E1's six configs come from a new `arms` block of `research/configs/pilot-design.json`, read only by the config writer (`arm_configs`): each is its H4 member's config as the writer writes it, but for its name, cassette folder, the condition (C4) and the first 300 items. `compute` never reads the block, so `research/results/h1-pilot-design.json` is unchanged. Each config keeps H4's cap, 46.21, since card PC19 writes the paid window's (E1's step, 70.11). A suite, `research/configs/pilot-e1.json`, counts all six.

**Why.** The card asks for configs from the design script's writer that differ only in the condition and the items; deriving them from the generated H4 configs keeps them equal by construction. Writing E1's cap now would do card PC19's step out of order.

**Result.** The tests compare every key; the H4 configs and the design's result are byte for byte unchanged.

**Consequence.** Card PC19 moves the six caps.
