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
  - docs/tasks/lead-decisions.md
  - "uv run pytest research/tests/test_pilot_roster.py"
supersedes: docs/log/2026-12-01-pc2-decision-judge-left-unpinned.md
---

**What.** The judge `openai/gpt-6.1-terra` is pinned to OpenAI's own `openai` endpoint by the seed-first rule, its calls sent without `temperature`. The lead's answer of 2026-12-01: "Terra, no temperature".

**Why.** No endpoint of the model lists `temperature`, which both judges sent; the lead chose to keep the model and drop the parameter. The slot's `omit` field was added after the listing was read, on the lead's answer.

**Result.** The judge's parameters are `max_tokens`, `response_format`, `seed` and `structured_outputs` (and `reasoning` once pi-ai can resolve the model), all listed by `openai`; label seeded, pooled. It moves from `unpinned` to the roster; `unpinned` is empty. A new test keeps a slot that no endpoint qualifies for unpinned with its reasons.

**Consequence.** A pilot judge config sets no temperature; every call is still seeded and cached (ADR 0017).
