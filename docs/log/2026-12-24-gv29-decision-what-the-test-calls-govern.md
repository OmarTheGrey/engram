---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV29
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/tests/test_prereg.py
  - research/configs/claims.json
  - research/results/MANIFEST.md
supersedes: none
---

**What.** A results file the claims ledger cites is Govern's when its evidence entry or the config its MANIFEST row names mentions a Govern card (GV, or PC11 onwards). It counts as registered when its path stands in the text before the proposed section, as proposed when a proposal names it. A second test holds every Govern config that writes a result to a registered experiment's harness, a registered heading or a proposal's heading.

**Why.** No register field marks a card's plan; card names in configs are what the record already writes. The second test catches results not yet in the ledger (cards GV6 and GV23).

**Result.** Six files qualify; only `research/results/h2-perf-budget.json` was unnamed before P9. Of the configs, `durability.json` and `guard-surfaces.json` failed first.

**Consequence.** A new Govern result needs a section before its row.
