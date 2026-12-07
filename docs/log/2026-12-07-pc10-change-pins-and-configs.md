---
date: 2026-12-07
author: claude-orchestrator
type: change
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints.json
  - research/configs/spend-ratios.json
  - research/configs/pilot-roster.json
  - research/configs/h1-gatemem.json
supersedes: none
---

**What.** Every pin of M1 moves from V4 Pro at `wafer/us` to Flash at `deepinfra/fp8`.

**Why.** The lead's decision of 2026-12-07.

**Result.** Before: `answer_model` `openrouter/deepseek/deepseek-v4-pro-0813`, `order` `["wafer/us"]`. After: `openrouter/deepseek/deepseek-v4-flash-0731`, `["deepinfra/fp8"]`, `allow_fallbacks` false and `require_parameters` true as before, in h1-gatemem, h1-mem-inv, h2-longmemeval-c2, h2-longmemeval-c5-medium, h3-lint-model, l3-pilot, smoke-h1-gatemem, smoke-h1-mem-inv and, through `--write-configs`, every pilot config. Added: the two models' entries, pins and the rule's amendment in openrouter-endpoints.json; their entries in spend-ratios.json; the M1 and M1-fallback slots in the roster. Fixture replays, cassettes and scripted configs are untouched; the four cost rows rerun byte for byte.

**Consequence.** A live run on V4 Pro is refused by every pin.
