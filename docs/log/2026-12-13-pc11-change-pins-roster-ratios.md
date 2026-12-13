---
date: 2026-12-13
author: claude-agent
type: change
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints.json
  - research/configs/pilot-roster.json
  - research/configs/spend-ratios.json
  - packages/runner/src/model/custom-models.json
supersedes: none
---

**What.** The listings of 2026-12-13, the amended rule's pins, the roster and the spend ratios for the open-weight roster.

**Why.** The lead's decisions of 2026-12-13.

**Result.** Before: M1 DeepSeek V4 Flash at `deepinfra/fp8`, judges terra, H4 Muse Spark and two free models. After: eleven roster entries, every one pinned by `cheapest-8bit` from `research/configs/openrouter-endpoints/2026-12-13/` (twelve files, hashed): M1, judge, B1, M1's fallback, H5's simulator and six H4 members; the free and Muse Spark rules retired as records; spend-ratios entries for each pin, Terra's at `openai/flex` added, earlier entries kept with notes; custom entries for Qwen4-35B-A3B and DeepSeek V4.1 Flash 1017, and Gemma's price replacement. `research/scripts/pilot_roster.py` reads a later model list and `rereads`. Tests: `test_pilot_roster.py`, `test_run_limits.py`, `rv6-endpoints.test.ts`, `pc11-pilots.test.ts`, `pc2-judge.test.ts`, `pc2-spend.test.ts`.

**Consequence.** A live run on any old pilot pin is refused.
