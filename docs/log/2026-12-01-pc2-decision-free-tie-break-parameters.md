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
  - research/configs/openrouter-endpoints/2026-12-01/models.json
  - "git log --oneline -1 44c0b2f2"
  - "uv run pytest research/tests/test_pilot_roster.py"
supersedes: docs/log/2026-12-01-pc2-decision-free-one-per-maker.md
---

**What.** In the free order, a context tie now goes to the model with more total parameters, then id. The lead's answer of 2026-12-01 named the result: "the best free model per maker. This gives Nemotron 3 Ultra (NVIDIA) and Gemma 4 31B (Google)".

**Why.** Both Gemma 4 models list 262,144 tokens, and the id tie-break kept 26B A4B, not the 31B the answer names. The listing has no parameter field, so the count is read from `hugging_face_id`: its first hyphenated token `<n>B` (31B gives 31; 26B-A4B gives 26, the active A4B unread); a model without one sorts after. Committed before regenerating (44c0b2f2), after the listing was read.

**Result.** F1 Nemotron 3 Ultra (550B), F2 Gemma 4 31B. A test pins the tie; dropping the parameter key fails it.

**Consequence.** The roster is M1, judge, B1, Muse Spark, F1, F2.
