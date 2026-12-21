---
date: 2026-12-21
author: claude-orchestrator
type: change
card: GV23
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/guard-stats.test.ts
  - packages/server/test/guard-spans.test.ts
  - packages/cli/test/guard-stats.test.ts
  - packages/cli/test/parity.test.ts
  - research/tests/test_guard_stats_slo.py
  - fixtures/guard-stats/slo-agreement.json
supersedes: none
---

**What.** The review's ten findings closed: the refusal test asks the busy server; no exact time served; `--slo` as card GV2's table, one fixture for both; ADR 0043 decision 2 amended; unmeasured counts null; `engram mcp --http --stats-reader`; `guard stats for release` a question, populated leakage probes, the surfaces bench timed from spawn, one time format, NaN left out; plumbing for two routes only, one binary search, one parse and hash, the export flushed after the answer; GV2's probe noted; GV31's text in the pull request. None left open.

**Why.** The lead: as good and as fast as it can be.

**Result.** Pilot-run code edited: `routes.ts`, `contract.ts`, `app.ts`, `export.ts`, `otel.ts`, `packages/core/bench/guard.ts`. Registered bytes: export off unless named; fixture replays and the leakage row in the pull request.

**Consequence.** Four plants, each caught.
