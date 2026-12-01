---
date: 2026-12-01
author: claude-agent
type: change
card: PC1
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - uv run pytest research/tests/test_prereg.py
supersedes: none
---

**What.** The pre-registration now registers the pilot programme (ADR 0054): a section above the hypotheses, each of H1 to H5 marked as the design of a confirmatory study not executed, its pilot beside it, the pre-tag conditions restated and the new dates.

**Why.** Card PC1: three living documents still described H1 live from 1 to 8 December as four shards, Gate C on 13 December and five confirmatory tests, which ADR 0054 contradicts.

**Result.** The section gives the standing, the evidence tiers, the rule that a pilot decides nothing, the statistics a pilot reports, the roster, the draws, the five pilots, the budget, the order and dates and reproduction, every figure from `research/configs/pilot-roster.json` or `research/results/h1-pilot-design.json` at a key path. H1 to H5's fields are unchanged; `test_prereg.py` passes, 10 tests.

**Consequence.** The lead reads the text before it merges, then tags `prereg-v1` and deposits it before 15 December 2026.
