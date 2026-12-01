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
  - packages/runner/src/model/custom-models.json
  - packages/runner/test/pc2-judge.test.ts
supersedes: docs/log/2026-12-01-pc2-finding-judge-unpinned.md
---

**What.** The judge `openai/gpt-6.1-terra` is now pinned and the runner can call it; what remains unchecked is the live request.

**Why.** The earlier finding said no endpoint fit and the runner could not resolve the model. The lead's answer "Terra, no temperature" and the custom model entry changed both.

**Result.** Pinned to `openai`, sent `max_tokens`, `reasoning` (effort none), `response_format`, `seed` and `structured_outputs`, all listed by the endpoint. `builtinLiveModels` resolves it as a copy of GPT-5.4 on the seeded API. Not checked offline: pi-ai names the output limit `max_completion_tokens` where the endpoint lists `max_tokens`, as card R6 disclosed for every pin.

**Consequence.** PC5's first judge call is the live check; a refusal stops the run before more is spent.
