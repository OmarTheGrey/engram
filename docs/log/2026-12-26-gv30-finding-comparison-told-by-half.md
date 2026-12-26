---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV30
chapter: results
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-rls-baseline.json
  - README.md
  - docs/research/deck-facts.md
  - docs/research/positioning.md
  - research/tests/test_record_figures.py
supersedes: none
---

**What.** The independent review's B1. The draft compared the guard with row-level security and left out what goes worst for it.

**Why.** It quoted 50.8 per cent against 46.5 and "spans zero", and set the guard's 1,690 facts beside the baselines' 717 alone.

**Result.** Now said in all three documents and held by a test: the exploratory full policy returned the same 1,690 of 1,709 permitted facts; on 143 of 3,344 questions only the guard held a forbidden item, on none only the policy; on forbidden, purpose-bound and paraphrase questions the policy is lower by 13, 33 and 12 points, clear of zero. The cause is the owner rule, by a count added after the first results were read. Also the baselines' 92 of 187 audience facts, and 348 against 345 overall.

**Consequence.** The case for Govern beside Postgres is the explanation and the record, never a lower leak rate.
