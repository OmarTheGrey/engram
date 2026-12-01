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
  - docs/tasks/lead-decisions.md
  - "git log --oneline -1 7558e701"
  - "uv run pytest research/tests/test_pilot_roster.py"
supersedes: docs/log/2026-12-01-pc2-decision-roster.md
---

**What.** The free rule keeps the first passing model of each maker (the id's author), in the existing order. The lead's answer of 2026-12-01: "One per maker". The unseeded fallback now counts makers.

**Why.** All three free models were NVIDIA's, so H4's pilot spanned three makers. This rule change comes after the listing was read; it was committed (7558e701) before regenerating.

**Result.** Two makers pass: F1 Nemotron 3 Ultra (NVIDIA, 1,000,000 tokens) and F2 Gemma 4 26B A4B (Google, 262,144). The coordinator expected Gemma 4 31B, but both Gemmas list 262,144 tokens and the order breaks the tie by id, giving 26B. No third maker passes. The roster is now M1, judge, B1, Muse Spark, F1, F2.

**Consequence.** H4's pilot can span five makers. Taking 31B would need another tie-break, the lead's call.
