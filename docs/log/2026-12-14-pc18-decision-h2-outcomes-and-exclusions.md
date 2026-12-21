---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: H2
evidence:
  - research/analysis/h2.py
  - research/tests/test_h2_coprimary.py
supersedes: none
---

**What.** H2's two outcomes per utility session: U is one when `utility_ok` and `action_ok` both hold (MGS's U), the answer rate one when `action_ok` holds. A session with a named exclusion (a refused answer call) or capped by the turn limit leaves both outcomes; a session whose judge gave no completeness verdict leaves U only. Each bound is 10 percent of C2's rate over the items the contrast pairs; the violation rule compares point estimates. Each LongMemEval arm reads its own condition's rows of a runner `results.jsonl`.

**Why.** A cut-off or refused session's action is not the model's finished answer; `action_ok` is deterministic, so a missing completeness verdict need not drop it from the answer rate. Pairing on the contrast's own items keeps the bound on the difference's base.

**Result.** Planted tests pass.

**Consequence.** Card PC7 runs; nothing new to convert.
