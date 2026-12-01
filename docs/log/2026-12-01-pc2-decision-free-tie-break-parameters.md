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

**What.** The free rule keeps the first passing model of each maker (the id's author), in an order that breaks a context tie by total parameters, then id. The lead chose the option "the best free model per maker. This gives Nemotron 3 Ultra (NVIDIA) and Gemma 4 31B (Google)".

**Why.** All three free models had been NVIDIA's. Both Gemma 4 models list 262,144 tokens, so the id tie-break gave 26B A4B, not the 31B the option names. The listing has no parameter field: the count is the first `<n>B` token of `hugging_face_id` (31B gives 31; 26B-A4B gives 26). Both rules came after the listing was read; each was committed before regenerating (7558e701, 44c0b2f2).

**Result.** F1 Nemotron 3 Ultra (550B), F2 Gemma 4 31B. Tests pin both rules.

**Consequence.** The roster is M1, judge, B1, Muse Spark, F1, F2.
