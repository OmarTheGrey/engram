---
date: 2026-12-14
author: claude-orchestrator
type: change
card: GV23
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/guard-spans.test.ts
  - packages/server/test/guard-stats.test.ts
  - packages/cli/test/guard-stats.test.ts
  - packages/core/test/bench/guard-surfaces.test.ts
  - research/tests/test_guard_surfaces.py
  - docs/tasks/GV23.md
supersedes: none
---

**What.** A guard's decision span is followed by five stage spans, its children. The app keeps fixed-bucket histograms per stage, the plane's call and the served time, the first guard apart, each surface counted, and guards that released nothing. `POST /guard/stats`, `engram guard stats` (with `--slo`, `--budget`), `memory_guard_stats` with a skill example, `engram serve --stats-reader`, the serve screen's G. `make guard-surfaces` times in process, HTTP with and without a key, and MCP over stdio.

**Why.** Plan section 10.

**Result.** Pilot-run code edited: `packages/server/src/routes.ts`, `contract.ts`, `app.ts`, `export.ts`, `packages/core/src/export/otel.ts`. Registered bytes: decisions unchanged (export off unless named, a new read-only route); the 14 fixture configs replayed with zero new calls, `make bench BENCH=gatemem` passed; the leakage row moved (its measurement entry).

**Consequence.** GV31's declared list gains `guardStats`.
