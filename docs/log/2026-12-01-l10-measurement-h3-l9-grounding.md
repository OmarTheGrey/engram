---
date: 2026-12-01
author: claude-agent
type: measurement
card: L10
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h3-l9-grounding.json
  - research/configs/l9-grounding.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/l9_grounding.py --config research/configs/l9-grounding.json --out research/results/h3-l9-grounding.json"
supersedes: docs/log/2026-11-28-l9-measurement-grounding-after-review.md
---

**What.** The unregistered proof-of-concept row `h3-l9-grounding` moved: sha256 `4b323b63...`, MANIFEST commit ed3d3243.

**Why.** Its two runs read every fixture of `fixtures/faults/model`, which gained the later-update pair, and its grounded prompt follows the plain one (decision entry of the same day).

**Result.** Still a proof of concept on fixtures with a scripted model, not a hypothesis result. Each run sends 54 calls (was 51), 0 new in either replay. The new pair is flagged and its quotes found at every seed: plain findings 17 (was 14), 1 against a pass label as before; grounded findings 14 (was 11), 0 against one; ungrounded 3 and 2 of them labelled flag, as before.

**Consequence.** The register and the results page are regenerated.
