---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/h1-arms-cost.json
  - docs/research/evaluation-plan.md
supersedes: none
---

**What.** The evaluation plan's per-arm estimates differ from the recount, in both directions.

**Why.** The plan's figures were the session's, computed in memory. The recount uses card PC11's cost model, whose high estimate gives every answer call 1,024 reasoning tokens, and 4,096 to a model that cannot turn reasoning off (Muse Glimmer 30B, LFM2.5-24B-A2B, gpt-oss-safeguard 20B).

**Result.** High estimates against the plan's: instruction arm 14.30 against about 26 (M1's column costs nothing new); demonstration 28.07 against about 13; guard models 25.21 against about 12; deadline curve 0.47 against about 3; labeller 0.13 against about 2; judge check 2.08 against about 2. Total with the design 140.47 against about 139.

**Consequence.** The pre-registration cites the recount; the margin under 150 is 9.53.
