---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV46
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
  - make rls-baseline
supersedes: none
---

**What.** Two reruns of `make rls-baseline` after the review stopped, past 750 and past 3,000 probes: no answer within `openPostgres`'s 35 seconds to one insert of an explanation row.

**Why.** Not known. The server cancels a statement at 30 seconds and ends an idle transaction at 30, and neither answer came. The disk was quiet. Load is not shown to be the cause: the second stall was inside a queue slot, and two runs on as busy a machine, watched by a second process, finished with no statement active for two seconds. A reply lost between Node and its worker thread would fit.

**Result.** No limit was changed. A failed run writes nothing. The first watched run gave the first run's rows byte for byte, and the second, the committed one, the same figures.

**Consequence.** The transport deserves its own look; card GV8 logged such a stall as load.
