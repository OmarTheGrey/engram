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
supersedes: docs/log/2026-12-26-gv21-measurement-crosswalk-c44.md
---

**What.** MANIFEST row `research/results/h1-crosswalk.json` rerun for card GV30 with three claims added: clearance (C56), the deadline (C57) and the guard's record (C58).

**Why.** Card GV30, amended by ADR 0073 decision 19: the compliance pack covers the guard.

**Result.** A support artefact. 58 claims, 55 evidenced by 149 tests in 47 files, 3 not evidenced, 37 obligations; before, 55, 52, 134 and 40. Claims C01 to C55 and the obligations are unchanged. sha256 `c04a267c...`.

**Consequence.** Card GV21 changes C44's words: the row is rerun at the rebase, never merged by hand.
