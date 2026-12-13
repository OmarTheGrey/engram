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
  - docs/research/team-memory-bench.md
supersedes: none
---

**What.** The splits shared every question template, probes carried no template id, and aggregation had sixteen clusters.

**Why.** A model tuned on the development split could learn the test split's phrasing, and a bootstrap needs clusters.

**Result.** Every probe records its template, subject and set; a third of each kind's fact templates and each family's question templates appear in the test split only (checked); aggregation has 51 sets; the datasheet names the subject as the bootstrap cluster and states that the splits share the organisation's people.

**Consequence.** None beyond the checks.
