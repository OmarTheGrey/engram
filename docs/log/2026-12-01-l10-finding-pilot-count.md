---
date: 2026-12-01
author: claude-agent
type: finding
card: L10
chapter: evaluation
pillar: plane
hypothesis: H3
evidence:
  - research/configs/l3-pilot.json
  - fixtures/faults/model/contradiction-update.flag.json
  - "make run CONFIG=research/configs/l3-pilot.json COUNT=1"
supersedes: docs/log/2026-11-19-l3-finding-pilot-count.md
---

**What.** The live L3 pilot makes 54 model calls: 18 per seed over seeds 1 to 3, 39 for contradiction and 15 for unsupported-claim.

**Why.** Card L10 added the later-update fixture to `fixtures/faults/model`, which the pilot reads whole, and lengthened the contradiction prompt by 216 characters; review finding L10-2 asked for the count to be restated.

**Result.** `make run CONFIG=research/configs/l3-pilot.json COUNT=1` prints "calls: 54 = 18 per seed x 3 seeds (1, 2, 3)" and 15,718 prompt characters per seed across the five fixtures (was 12,178 across four), each named by its sha256; no model called.

**Consequence.** At about 4 characters per token the pilot sends about 11,800 input tokens in all and at most 13,824 output tokens (54 x 256): still a small cost on any candidate model.
