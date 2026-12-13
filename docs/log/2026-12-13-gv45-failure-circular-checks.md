---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_bench.py
  - research/tests/test_team_memory_bench.py
  - research/tests/test_team_memory_oracle.py
supersedes: none
---

**What.** The first pass chose probes with the oracle and then checked the oracle against itself.

**Why.** A check that cannot disagree shows nothing.

**Result.** Probes are now built by intent from the structure alone (`_Probes`, which a test shows never names the oracle), and the oracle must agree with every intent or the build fails; 3,536 of 3,536 agree. A second reference oracle written apart in the tests agrees on every probe, and the hand-built oracle cases rise to 65. The register's row now says the oracle confirmed each intended outcome.

**Consequence.** A planted disagreement fails the checks, tested.
