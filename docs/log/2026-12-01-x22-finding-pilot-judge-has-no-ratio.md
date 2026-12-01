---
date: 2026-12-01
author: claude-agent
type: finding
card: X22
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - research/tests/test_run_limits.py
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** The ratio file and pi-ai 1.3.0's catalogue agree on all five registered models (test_run_limits.py, 39 pass). The pilots' judge, `openrouter/openai/gpt-6.1-terra` (the lead's answer of 2026-12-01), has no entry in pi-ai 1.3.0's catalogue, so it has no ratio and a live run that calls it refuses to start under the cap.

**Why.** A model the catalogue does not price has no ledger cost to convert, and the runner's built-in providers may not reach it.

**Result.** Its entry records its list price, 1 and 5 dollars per million, with `catalogue` and `ratio` null; a test pins that it is absent from the catalogue, so a pi-ai upgrade that adds it fails until the ratio is recorded.

**Consequence.** Card PC2 must decide how the runner calls gpt-6.1-terra and record its catalogue price and ratio here before PC5 runs under the cap; free models go in at ratio 0.
