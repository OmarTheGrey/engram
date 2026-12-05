---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW5
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - "ENGRAM_DELEGATION_SEED=-777 make test-one T=packages/core/test/property/delegation.test.ts"
supersedes: none
---

**What.** A vacuity guard of the delegation invariant failed under a fresh seed, with no counterexample.

**Why.** The review fix pass asked for five fresh seeds of the file alone; seed -777 is one.

**Result.** On Postgres, whose default is 60 runs, no run read as the agent after a grant to Dana had lapsed (`lapsedShareReads` 0); the property itself held. The rarer acts (that one, widenings, supersede closes, retention sweeps, approval decisions under delegation and the two refusals of card TW3) are now required of a run of 100 or more: SQLite's default of 300 and every deep run. The generator is unchanged, so every recorded seed and path still replays.

**Consequence.** Postgres's default run guards the commoner acts only.
