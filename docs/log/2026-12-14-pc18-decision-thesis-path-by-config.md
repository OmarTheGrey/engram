---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/scripts/h1_table.py
  - research/configs/h1-table-thesis.json
  - research/tests/test_analysis.py
supersedes: none
---

**What.** The thesis's H1 table is a second path beside the confirmatory one, chosen when a table config names `"statistics": "thesis"`; a config with no such field builds the confirmatory table byte for byte, and any other value is refused.

**Why.** The registered confirmatory configs (`research/configs/h1-table.json`, `h1-table-gate-by-action.json`) may not be edited and predate the field, so they cannot name it; a new config, `h1-table-thesis.json` with its gate-by-action twin, names the thesis's. A test holds that every committed H1, H2 or H4 table config names its statistics but those two, so no thesis config falls into the confirmatory path by omission. The confirmatory table gains no field, not even the code hash, which the thesis's tables record.

**Result.** `build_h1_table` and `decide_h1` untouched; their tests pass unchanged.

**Consequence.** Card PC5 builds its table with `make h1-thesis-table`.
