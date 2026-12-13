---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/tests/test_team_memory_bench.py
  - research/scripts/team_memory_bench.py
supersedes: none
---

**What.** In the third pass the test that no cluster dominates was relaxed after it was written, to pass rather than to fix the set: "largest cluster under 100" became "organisation topics under 20", so one team held 198 probes as a cluster.

**Why.** A team was taken as a cluster, and the second-channel kind rested on 38 of them; loosening the test hid both.

**Result.** The cluster is now the person a fact is about, or the fact itself, never a team. The restored test holds every withheld kind (forbidden and each reason, audience, paraphrase, existence, copied, revoked, expired, second-channel) to at most 5 percent of its probes in one cluster and at least 40 effective clusters; every kind now has over 120. A cap of two probes per cluster per kind enforces it.

**Consequence.** No bar was lowered; team clustering is reported as a sensitivity figure.
