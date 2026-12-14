---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV23
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/parity.test.ts
  - packages/server/test/leakage.test.ts
  - packages/runner/test/b3.test.ts
  - scripts/test/fixtures-ci.test.ts
supersedes: none
---

**What.** `make test` exited 2: 58 tests in 26 files failed, 34 of them timeouts and the rest a subprocess killed or a temporary folder left by a test cut short (runner, CLI parity and setup, TUI twin and reach, server leakage, core cedar and secrets, adapters' Letta revocation, scripts' lint-docs fixtures, UI batch, MCP supersede). The machine was saturated: about 31 of 32 cores busy, with `make guard-surfaces` and other agents' runs beside it.

**Why.** Load, not the change: no failure touches the statistics, the spans or the surfaces.

**Result.** Every failed file passes when the machine allows: the thirteen non-runner files together (615 tests), seven runner files together (168), then `lint-faults.test.ts` (19) and `b3.test.ts` (13, 317 s) each alone once the load fell.

**Consequence.** None for the code. The earlier `vitest run -u <file>` from the root ran every project, so it is not used again.
