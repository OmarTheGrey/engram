---
date: 2026-12-01
author: claude-agent
type: finding
card: PC1
chapter: limitations
pillar: research
hypothesis: H5
evidence:
  - docs/tasks/H5P.md
  - research/configs/pilot-roster.json
  - research/results/h1-cost.json
supersedes: none
---

**What.** Card H5P's row 22 said gpt-4.1 is unpriced at pi-ai 1.3.0's catalogue; the catalogue lists `openai/gpt-4.1` on `openai-completions` at 2 and 8 dollars per million tokens.

**Why.** The orchestrator flagged the sentence as wrong; checked in the catalogue file the roster names (`rule.catalogue.path`), read from the installed pi-ai 1.3.0.

**Result.** The cost table lists `openrouter/openai/gpt-4.1` among its unpriced models because it reads pi-ai's prices from those `research/results/h1-cost.json` records for its candidates (read 2026-10-15), not from the whole catalogue. Row 22 now says the sentence was wrong.

**Consequence.** Entering the retail judge's ratio needs no custom catalogue entry; the harness card reads pi-ai's price.
