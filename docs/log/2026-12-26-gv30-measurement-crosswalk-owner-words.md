---
date: 2026-12-26
author: claude-orchestrator
type: measurement
card: GV30
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-crosswalk.json
  - research/configs/crosswalk.json
  - research/results/MANIFEST.md
  - docs/compliance/README.md
  - "uv run python research/scripts/crosswalk.py --config research/configs/crosswalk.json --out research/results/h1-crosswalk.json --table docs/compliance/README.md"
supersedes: docs/log/2026-12-26-gv30-measurement-crosswalk-c56-c58.md
---

**What.** MANIFEST row `research/results/h1-crosswalk.json` rerun after one sentence of C56's limits was corrected: clearance never keeps an item from its owner, who still needs the scope or a grant.

**Why.** The review's B3.

**Result.** A support artefact. 58 claims, 55 evidenced by 149 tests in 47 files, 3 not evidenced, 37 obligations, as before; only that sentence changed. sha256 `1b7b2a9d...`.

**Consequence.** Card GV21 changes C44's words: the row is rerun at the rebase.
