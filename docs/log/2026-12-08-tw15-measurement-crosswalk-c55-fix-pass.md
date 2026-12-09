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
  - "uv run python research/scripts/crosswalk.py --config research/configs/crosswalk.json --out research/results/h1-crosswalk.json --legal .engram/upstream/legal --table docs/compliance/README.md"
supersedes: docs/log/2026-12-08-tw15-measurement-crosswalk-c55.md
---

**What.** MANIFEST row `research/results/h1-crosswalk.json` rerun after card TW15's review fix pass reworded claim C55 (an answer is prose only when a sentence outside an inference mark cites the evidence inline; a refusal names the person by id), named three more tests and said in its limits that "shared with you" covers items read by membership too.

**Why.** The fix pass changed what C55 states; the row moves with it.

**Result.** A support artefact. `summary`: 55 claims, 52 evidenced by 134 tests in 40 files, not evidenced C30, C50 and C51, 37 obligations; all 37 quotes stand in the Official Journal texts. Only C55's row changed. sha256 `be233f17...`, MANIFEST commit 7b4a0822.

**Consequence.** The register cites the new bytes.
