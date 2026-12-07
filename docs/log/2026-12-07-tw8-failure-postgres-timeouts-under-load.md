---
date: 2026-12-07
author: claude-orchestrator
type: failure
card: TW8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/doctor-review.test.ts
  - packages/cli/test/setup.test.ts
supersedes: none
---

**What.** The final gate run of the seven projects (core, server, MCP, view, UI, CLI, scripts) on the branch at 1a5ca6c2 passed 8,437 tests and failed five, each at the 30 s timeout: two in `doctor.test.ts`, two in `doctor-review.test.ts` and one in `setup.test.ts`, all on the embedded Postgres.

**Why.** Three other builders (cards TW11, TW12, TW13) ran their suites on the same machine at the same time, each with its own embedded Postgres; none of the five touches code card TW8 changed.

**Result.** The three files rerun alone pass, 83 tests.

**Consequence.** None for the code; logged once, as the brief asks.
