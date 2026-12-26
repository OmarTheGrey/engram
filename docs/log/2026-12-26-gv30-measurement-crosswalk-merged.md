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
supersedes: docs/log/2026-12-26-gv30-measurement-crosswalk-owner-words.md
---

**What.** MANIFEST row `research/results/h1-crosswalk.json` rerun at card GV30's last rebase, over card GV21's.

**Why.** Card GV21 changed claim C44's words and card GV30 added C56 to C58, so neither branch's file was the merged one.

**Result.** A support artefact. 58 claims, 55 evidenced by 149 tests in 47 files, 3 not evidenced, 37 obligations. C44 reads as card GV21 left it, C56 to C58 as this card did. sha256 `eb6d6606...`.

**Consequence.** None; the register, the ledger and the page follow.
