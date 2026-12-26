---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV55
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/transport.test.ts
  - docs/tasks/GV55.md
  - "make test-one T=packages/core/test/db/transport.test.ts"
supersedes: none
---

**What.** After one error, "postgres worker signalled without a reply", a Postgres handle stayed open with its answers one behind. In the code since card E1.1.

**Why.** The worker raises a flag, then notifies. Preempted between the two, it woke the main thread's sleep on the next request, whose late answer was then taken for the one after.

**Result.** Seen unforced once, in card PC17's tests. Forced outside a transaction the shift stayed; inside one it usually ended within a few statements. With two people alternating over 36 served requests on a handle one behind, every guard, read, export and write was refused and no other person's item content appeared; /consent and /withholds said falsely that there were none, and /twin/hold/marks returned another person's withhold as the caller's own.

**Consequence.** The wait loops on the flag, and each answer carries its request's number.
