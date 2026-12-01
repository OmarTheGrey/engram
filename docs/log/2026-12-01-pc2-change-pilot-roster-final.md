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
  - research/scripts/pilot_roster.py
  - research/tests/test_pilot_roster.py
  - packages/runner/test/pc2-judge.test.ts
  - "uv run pytest research/tests/test_pilot_roster.py"
supersedes: docs/log/2026-12-01-pc2-change-pilot-roster.md
---

**What.** The pilot roster as it stands after the lead's answers and the review, derived offline from OpenRouter's listings of 2026-12-01.

**Why.** Card PC2; the first change entry named a roster the fix passes replaced.

**Result.** Six entries: M1 on `wafer/us` (mxfp4); the judge GPT-6.1 Terra on `openai`, sent no `temperature`, at reasoning effort none, resolved from the runner's custom model entry; B1 GPT-5.4 on `openai`; Muse Spark 1.3 on `google-vertex/global`; F1 Nemotron 3 Ultra (NVIDIA) and F2 Gemma 4 31B (Google), free and seeded. `unpinned` is empty. "35 passed" in the roster tests and "9 passed" in `pc2-judge.test.ts`. Every mutant the review found surviving now fails a test.

**Consequence.** PC3 sizes the pilots from this roster; X22's ratio file takes its rows after X22 merges.
