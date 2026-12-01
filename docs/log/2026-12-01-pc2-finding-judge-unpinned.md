---
date: 2026-12-01
author: claude-agent
type: finding
card: PC2
chapter: limitations
pillar: research
hypothesis: H1
evidence:
  - research/configs/pilot-roster.json
  - research/configs/openrouter-endpoints/2026-12-01/openai_gpt-6.1-terra.json
  - packages/runner/src/judge.ts
supersedes: none
---

**What.** The judge `openai/gpt-6.1-terra` cannot be pinned by the rule, and the runner cannot call it today (the roster's `unpinned`).

**Why.** The lead's answer 5 of 2026-12-01 names it for both judges. Both judges send `temperature` (0, upstream's), and pins carry `require_parameters: true`.

**Result.** All five endpoints list `seed`, none lists `temperature` (Azure's also lacks `max_tokens`). Seed-first on seed alone would pick OpenAI's own `openai`, at 1 and 5 dollars per million. Also, pi-ai 1.3.0's catalogue has no entry for the model, so `liveJudgeCall` throws "no live judge model" and the ledger cannot meter it.

**Consequence.** A question for the lead before PC3: send the judges without `temperature` on this model (a change to the judge's call), or another judge. Separately, PC5 needs the model in pi-ai's catalogue (a pi-ai bump or a registered custom model).
