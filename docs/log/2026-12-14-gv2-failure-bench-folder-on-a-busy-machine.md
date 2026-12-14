---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** In the full run of packages/core/test/bench on this busy machine two tests failed that pass alone: the outside burner read 0.548 cores against a floor of 0.6, since it never got a whole core, and the tiny Postgres run expected status complete, which the overload check, run until nothing is in flight since the third fix pass, does not give on a loaded machine.

**Why.** Both assumed an idle machine: a whole core for the burner, no queue for the tiny run.

**Result.** Each burner test compares the sampler's reading of the burner's pid with the burner's own process.cpuUsage over the same eight seconds, within 0.15 cores; the tiny runs assert the record's shape, an outcome for every request and a status consistent with them; a stub-server test pins complete.

**Consequence.** Closed in the fourth fix pass.
