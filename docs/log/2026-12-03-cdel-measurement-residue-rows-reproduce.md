---
date: 2026-12-03
author: claude-agent
type: measurement
card: CDEL
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/h3-erasure-residue-shred.json
  - research/configs/h3-erasure-residue.json
  - research/configs/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
supersedes: none
---

**What.** Both residue rows rerun alone after the verification fixes (V-2 to V-4 change the files and Letta stores they use) and the merge of main #228.

**Why.** The fixes reach the stores both rows run on.

**Result.** `uv run python research/scripts/h3_erasure_residue.py --config <config> --out <result>` for each: sha256 `39f2cd80...` and `d069b5b2...`, byte for byte the committed files, so the MANIFEST rows (commits `be9e7ccf`, `949d5f0d`) stand. No run edits a record during a purge, so the new recreate and removal paths are not reached. An engineering check on scripted cassettes, not a hypothesis result.

**Consequence.** None.
