---
date: 2026-12-08
author: claude-orchestrator
type: measurement
card: TW15
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-crosswalk.json
  - research/configs/crosswalk.json
  - research/results/MANIFEST.md
  - docs/compliance/README.md
  - "uv run python research/scripts/crosswalk.py --config research/configs/crosswalk.json --out research/results/h1-crosswalk.json --legal .engram/upstream/legal --table docs/compliance/README.md"
supersedes: docs/log/2026-12-05-tw31-measurement-crosswalk-c54.md
---

**What.** MANIFEST row `research/results/h1-crosswalk.json` rerun on branch tw15-answer-contract after card TW15 added obligations AIA-50-1, AIA-50-2 and AIA-50-5 and claim C55 (every twin answer the definition builds carries the label and the stamp), and corrected the README's paragraph on Article 50.

**Why.** The card names this row; a new claim and three obligations move it.

**Result.** A support artefact. `summary`: 55 claims, 52 evidenced by 131 tests in 40 files, not evidenced C30, C50 and C51 as before, 37 obligations, none without a claim. All 37 quotes stand in the Official Journal texts (`--legal`, run offline on copies whose sha256 equal the config's). Only C55, the three obligations, `sources` and `summary` changed. sha256 `0df9ecb9...`, MANIFEST commit 3face1b2.

**Consequence.** The register and the results page cite the new bytes.
