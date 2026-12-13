---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-design.json
  - research/configs/pilot-h1.json
  - research/configs/pilot-h2.json
  - research/tests/test_pilot_design.py
supersedes: none
---

**What.** Every variance slice runs last in its suite: `pilot-h1.json` runs GateMem, MEM-INV-Bench, then the slice; `pilot-h2.json` runs medium, strict, then both slices.

**Why.** A slice spends its run's cap; run first, it could leave a registered arm no room.

**Result.** `pilot-design.json`'s runner configs and suites are reordered and the configs regenerated; `test_no_variance_slice_precedes_a_registered_arm_in_any_suite` fails on any slice ahead of an arm.

**Consequence.** None for the costs.
