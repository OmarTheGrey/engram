---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW5
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - Makefile
  - "ENGRAM_DELEGATION_SEEN=1 make test-invariants"
  - "ENGRAM_DELEGATION_RUNS=2000 make test-invariants"
supersedes: none
---

**What.** For card TW5, the eleventh invariant, `packages/core/test/property/delegation.test.ts`, joins `make test-invariants` on SQLite and embedded Postgres.

**Why.** No invariant stated that an agent session holds a subset of its person's rights (ADR 0063, decisions 4 and 5).

**Result.** Default: 300 runs on SQLite and 60 on Postgres, about 20 seconds, no counterexample; 143 delegated acceptances, 69 delegated grants, 143 denied content-actor grants, 333 agent imports and 60 granted reads on SQLite. Deep run, 2,000 and 400 runs: no counterexample, all five invariant files passed in 112 seconds.

Pilot-run code edited: none; no file under `packages/*/src` changed.

Registered bytes: no MANIFEST row, preset, fixture or cassette touched; the other four invariant files ran unchanged in the deep run.

**Consequence.** No frozen mutant targets the new invariant: adding one moves the mutation audit's MANIFEST row, so it is left to a card that reruns it.
