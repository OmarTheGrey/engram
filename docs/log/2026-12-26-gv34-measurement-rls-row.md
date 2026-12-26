---
date: 2026-12-26
author: claude-orchestrator
type: measurement
card: GV34
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/gv-rls-baseline.json
  - research/configs/rls-baseline.json
  - research/scripts/rls_baseline.py
supersedes: none
---

**What.** `make rls-baseline` rerun whole, 3,344 probes, after its config's row for an audience and one limit were corrected (gv34-failure-rls-record-stale). Three lines of the result differ from card GV46's, each the config's own words: the guard's answer for an audience, how, and the limit. Every figure is byte for byte the earlier one, so card GV46's measurement stands. New sha256 40b97262.

**Why.** The file carries its config's table, so the corrected words reach it only through the script.

**Result.** No figure moved, which also shows the guard without an audience answering that benchmark as before this card.

**Consequence.** The MANIFEST hash, the register and the results page follow; the row's commit cell keeps naming the unchanged script's.
