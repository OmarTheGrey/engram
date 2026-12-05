---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW5
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-gate-mutation-audit.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/gate_mutation_audit.py --config research/configs/gate-mutation-audit.json --out research/results/h1-gate-mutation-audit.json
  - research/configs/gate-mutation-audit.json
supersedes: none
---

**What.** The gate mutation audit's row (card X16, a proof of concept, never a hypothesis result) rerun by its script with three new frozen mutants, one per invariant that had none.

**Why.** The testing convention gives a new invariant a mutant its test kills; the review of card TW5 asked for one, and for the tenth invariant and card TW61's property too.

**Result.** 35 of 37 mutants killed in 4 minutes on one worker, reproduced byte for byte at the branch head, survivors `I1-status-ignored` and `I1H-store-delete-skipped` as before. New and killed: `I10-person-route-any-person` (the approval queue), `I11-import-ignores-importer` (this invariant, through the MCP import tool's importer) and `CK-floor-skipped` (card TW61's floor). The sha256 moved from `842da604...` to `1dca01a6...`; the register and the results page are regenerated.

**Consequence.** After the squash merge the row's commit cell names the squash commit on main.
