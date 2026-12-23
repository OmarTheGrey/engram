---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/analysis/instruction_arm.py
  - research/configs/instruction-arm.json
  - research/configs/interim/interim-h1-gatemem.json
supersedes: none
---

**What.** Without interim, H1's C3 minus C4 on M1 on H1's items left out E1's 100 interim items, yet its text said "as H1 reports it". H1's own interim run covers only 67 of those 100. The other 33 are utility checkpoints there, so the figure removed checkpoints that H1's own table keeps.

**Why.** The table had one interim set and used it for both item sets.

**Result.** A test planting different E1 and H1 interim sets failed first. The config now names H1's own GateMem interim config (`h1_interim_items_from`), and the figures on H1's items leave out those items. With it unnamed, they are not given, and the table says why. The figures on E1's items still leave out E1's set.

**Consequence.** The freeze's inputs cover the new list.
