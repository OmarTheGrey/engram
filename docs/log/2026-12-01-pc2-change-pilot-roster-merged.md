---
date: 2026-12-01
author: claude-agent
type: change
card: PC2
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-roster.json
  - research/configs/spend-ratios.json
  - research/tests/test_pilot_roster.py
  - packages/runner/test/pc2-spend.test.ts
  - "uv run pytest research/tests/test_pilot_roster.py"
supersedes: docs/log/2026-12-01-pc2-change-pilot-roster-final.md
---

**What.** The pilot roster as merged: M1 on `wafer/us` (mxfp4); the judge GPT-6.1 Terra on `openai`, no `temperature`, reasoning effort none; B1 GPT-5.4 on `openai`; Muse Spark 1.3 on `google-vertex/global`; F1 Nemotron 3 Ultra and F2 Gemma 4 31B, free and seeded.

**Why.** Card PC2, after the lead's answers, the review and the verification.

**Result.** Each entry carries the routing a pilot config copies, `openrouter_provider` `{order: [tag], allow_fallbacks: false, require_parameters: true}`, which X22's cap reads as that one endpoint. Every model has its entry at that endpoint in `spend-ratios.json`, and a capped run calling all six opens. "38 passed" in the roster tests.

**Consequence.** PC3 sizes the pilots from this roster.
