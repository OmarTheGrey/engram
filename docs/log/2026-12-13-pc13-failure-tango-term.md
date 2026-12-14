---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC13
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/cluster.py
  - research/tests/test_cluster.py
supersedes: none
---

**What.** Tango's restricted maximum-likelihood term was written delta (1 + delta) where the solution of the constrained likelihood needs delta (1 - delta).

**Why.** The closed form was written from memory and tested only on cases (no discordance, equal discordance) where the term does not show.

**Result.** For b = 2, c = 9, n = 20 the interval was (-0.772, -0.027) against (-0.602, -0.027) from a direct numerical solution.

**Consequence.** The term is corrected, derived from the likelihood's derivative, and the tests compare it with a direct numerical constrained solution on three cases where b and c differ and neither is zero.
