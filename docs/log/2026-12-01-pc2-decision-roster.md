---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-roster.json
  - "uv run python research/scripts/pilot_roster.py --config research/configs/pilot-roster.json"
supersedes: none
---

**What.** The roster for the pilots: M1 on `wafer/us` (mxfp4) and B1's GPT-5.4 on `openai`, both card R6's pins and still listed; Muse Spark 1.3 on `google-vertex/global`; F1 to F3, NVIDIA's Nemotron 3 Ultra, 3.5 Lightning and 3.5 Super VL, each free, seeded, 1,000,000 tokens of context. The judge slot is unpinned (its own finding).

**Why.** The card's rule as fixed in the config, applied by the script: no choice is made by hand.

**Result.** When fewer than three free models pass, every passing one is kept and nothing is relaxed to fill three; here six passed, so the cut-off at three applied by context, then id. Each entry carries the routing a pilot config copies: `order: [tag]`, `allow_fallbacks: false`, `require_parameters: true`.

**Consequence.** If wrong, a pilot runs on a different free model; the roster is regenerated from a new listing in its own PR.
