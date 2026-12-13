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
  - docs/research/team-memory-bench.md
supersedes: none
---

**What.** "Zero by construction" was false for 51 forbidden probes: the second pass gave forbidden pairs to facts that also had a copy, some copies public in the organisation's scope.

**Why.** The second pair skipped expired facts but not facts with copies.

**Result.** A fact with a copy now carries only copied probes, and a check finds, for every forbidden, audience, paraphrase and existence probe, no item, fact or copy, that the asker and audience may be given holding the canary. The datasheet's sentence says exactly that.

**Consequence.** The construction claim is checked, not assumed.
