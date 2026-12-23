---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/scripts/f2_figure.py
  - research/configs/f2-figure.json
  - research/tests/test_instruction_arm.py
  - "uv run pytest research/tests/test_instruction_arm.py"
supersedes: none
---

**What.** The second review found F2's count check still tied no count to its role. Each count was only looked for in the evidence as a whole, so Nemotron 3.5 Lightning with total 3, Super VL with total 12 (each a dropped trailing zero, equal to the active count), either with its counts swapped, M1 swapped and LFM with total 2.45 were all accepted.

**Why.** The first fix closed a dropped leading digit only, and its entry claimed more.

**Result.** Refusals for each case failed first. The script now refuses a total below the active count, equal counts unless `active_basis` says dense, unequal counts for a dense model, an unknown basis, words stating a third count, and a comma before a count. The committed counts pass; no figure moved. 38 tests pass.

**Consequence.** With two counts stated, the larger is the total; the docstring, config and decision say only that.