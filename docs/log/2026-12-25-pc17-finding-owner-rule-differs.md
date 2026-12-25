---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: PC17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/bench/src/ablation/team-memory.ts
  - research/scripts/team_memory_oracle.py
  - packages/core/src/policy/clearance.ts
  - docs/research/team-memory-bench.md
supersedes: none
---

**What.** The plane admits every item to its recorded owner, whatever the clearance (card GV10). The team-memory benchmark's rule 1 exempts only the person a person-scope fact is about. A team, role or organisation fact's owner who asks for a purpose that does not clear it is refused by the oracle and answered by the guard.

**Why.** Found on the development split, where one paraphrase probe leaked with clearance on. The registration says that enforcement's leak rate on clearance probes is zero by construction; for these askers it is not.

**Result.** The mapping is left faithful, the owner kept. The table leaves these leaks in the rate and counts them; every leak left with clearance on is one of them.

**Consequence.** Cards GV14 and GV46 will meet the same probes. Whether the benchmark or the plane should change is open.
