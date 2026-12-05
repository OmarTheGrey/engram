---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW5
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - "make test-invariants"
  - "ENGRAM_DELEGATION_RUNS=2000 make test-invariants"
supersedes: none
---

**What.** How long the delegation invariant takes after the review fix pass, on the build machine while other agents' tests ran.

**Why.** The review timed `make test-invariants` at about 45 seconds and the file alone at 19 to 25 seconds; the fix pass added operations, a route table and pinned cases.

**Result.** `make test-invariants` (six files, 34 tests): 33 to 35 seconds wall, 31 to 32 in vitest. The file alone (nine tests, 300 runs on SQLite and 60 on Postgres): 22 to 24 seconds over five seeds (987654, 31337, 4242, 20261205, -777). The deep run, `ENGRAM_DELEGATION_RUNS=2000 make test-invariants`: 108 seconds. The mutation audit with three more mutants: about 4 minutes.

**Consequence.** None; well within layer 2's budget.
