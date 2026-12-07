---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC5.md
  - docs/tasks/prereg-v1-plan.md
  - "make run CONFIG=research/configs/pilot-h1.json COUNT=1"
supersedes: none
---

**What.** H1's GateMem pilot runs in four shards (`SHARD=i/4`, then `MERGE=4`), its MEM-INV-Bench part in one process; card PC5 may take fewer, recording why.

**Why.** Card PC5 said one process, the pilot being small; it now holds 14,304 sessions and up to 41,544 judge calls. Card RV6's shards give the unsharded run's results byte for byte on merge.

**Result.** Under RV6's rule each shard checks the shared spend root against H1's cap before each session, so the run can pass the cap by at most four sessions' cost, about three cents at the high estimate (96.29 over 14,304 sessions); each shard also rechecks its pinned prices hourly. PC5's step 2 and the runbook say so.

**Consequence.** Card PC5 records its choice of shards in a decision entry.
