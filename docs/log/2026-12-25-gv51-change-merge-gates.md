---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-work.test.ts
  - packages/core/test/unit/plane/index-rank.test.ts
  - packages/core/test/property/principal-snapshot.test.ts
  - docs/log/2026-12-24-gv51-failure-core-run-under-load.md
supersedes: none
---

**What.** The gates on the head rebased onto 7a7a01985, each by its own exit code: the card's acceptance (guard-work, 15 passed; index-rank, 3 passed), `make test-invariants`, `make lint`, `make lint-docs`, `make api-check`, the register, ledger and page checks, AGENTS.md equal to CLAUDE.md, the 19 runner fixtures replayed with zero new calls and `make bench BENCH=gatemem` (predictions sha256 9f24b09c...), each exit 0.

**Why.** The merge step's gates.

**Result.** The core project passed 6,442 tests and failed two on Postgres under the machine's load (guard-harness at 300 s, guard-plans' ANALYZE cancelled at 30 s), the files the card's load entry names; each passed alone straight after. No migration, so the erasure-residue rows were not regenerated; no research file changed.

**Consequence.** Ready to merge.
