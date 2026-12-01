---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/pilot-roster.json
  - packages/runner/src/model/custom-models.json
  - research/configs/openrouter-endpoints/2026-12-01/models.json
  - "uv run pytest research/tests/test_pilot_roster.py"
supersedes: none
---

**What.** The pilots' judge, `openai/gpt-6.1-terra`, runs with reasoning effort "none". The orchestrating session's decision of 2026-12-01, under the lead's delegation; OpenRouter's default for the model is "medium".

**Why.** The registered GPT-4o judges did no reasoning, LongMemEval's judge answers in about 10 tokens, and no reasoning keeps the judge's cost and variance down. Review finding PC2-3: until now the effort followed from the custom entry's thinking levels with no record.

**Result.** The judge slot declares `reasoning_effort: "none"`. The script pins it only if the catalogue sends exactly that (pi-ai sends `thinkingLevelMap.off`, "none" in `custom-models.json`), and the roster entry records it. A test refuses "medium" and none sent; disabling the check fails it. The pinned `openai` endpoint lists `reasoning`, and "none" is among the model's efforts.

**Consequence.** The thesis states the judge ran without reasoning.
