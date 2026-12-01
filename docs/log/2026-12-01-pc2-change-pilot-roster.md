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
  - research/configs/openrouter-endpoints/2026-12-01/models.json
  - "uv run pytest research/tests/test_pilot_roster.py"
supersedes: none
---

**What.** The pilot roster: OpenRouter's keyless model list and 22 endpoint lists, read once on 2026-12-01 and committed as served with their sha256; `pilot_roster.py` derives the roster from them, pi-ai 1.3.0's catalogue and card R6's snapshot; 24 tests check it offline.

**Why.** Card PC2: every model a pilot may call, pinned by id, endpoint and date, with seed, context, price and ratio, before PC3 sizes the pilots.

**Result.** Six entries: M1 (`wafer/us`, mxfp4), B1 (`openai`), Muse Spark 1.3 (`google-vertex/global`), and three free NVIDIA models. The judge is reported unpinned. "24 passed". Mutations killed: dropping the two-seeded condition, sorting context ascending, admitting unseeded always.

**Consequence.** PC3 and X22 read `research/configs/pilot-roster.json`; `research/configs/openrouter-endpoints.json` is unchanged.
