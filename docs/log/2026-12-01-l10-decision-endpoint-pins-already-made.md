---
date: 2026-12-01
author: claude-agent
type: decision
card: L10
chapter: design
pillar: research
hypothesis: H3
evidence:
  - research/configs/l3-pilot.json
  - research/configs/h3-lint-model.json
  - docs/log/2026-11-27-r6-change-test-holds-runner-judge-and-lint-pins.md
supersedes: none
---

**What.** Step 5 (pin the lint configs' OpenRouter endpoints) is not done here: card R6 already pinned both.

**Why.** `l3-pilot.json` and `h3-lint-model.json` on main name `openrouter_provider.answer` with order `wafer/us`, `allow_fallbacks: false` and `require_parameters: true`, for `openrouter/deepseek/deepseek-v4-pro-0813`, and R6's test holds the lint pins. Step 5 applied only if R6 had left them unpinned.

**Result.** `git diff origin/main -- research/configs/l3-pilot.json research/configs/h3-lint-model.json` is empty on this branch.

**Consequence.** Neither config changes in this PR; the pilot runs on pinned endpoints as it stands.
