---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW8
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - packages/core/src/policy/confirm.ts
  - packages/core/test/unit/plane/confirm.test.ts
supersedes: none
---

**What.** The delegation invariant's generator 4 failed on its first run: seed -1005219707, path 280:0:3:0:1:10:10:11:11:10:10:11:11:4:4:4:4:4, shrunk to an agent's interview answer held as a candidate, Dana's close of it at its own start, and Dana's confirmation, which threw `InvalidCallError` from the keyed write ("valid_to is not after valid_from").

**Why.** A guess closed at its start covers no time; the keyed write refuses such a window before the log is touched, and the confirmation passed it on.

**Result.** The rule refuses it first, one deny event under `engram/confirm/not-a-guess` ("covers no time"); a unit test pins it; the seed and path replay green; default runs pass on SQLite and Postgres.

**Consequence.** Every path into the keyed write from a confirmation is now a decision, not a throw.
