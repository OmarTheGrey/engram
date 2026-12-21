---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/bench/test/residue/check.test.ts
  - packages/core/test/unit/db/migrate-race.test.ts
  - scripts/test/no-docker.test.ts
supersedes: none
---

**What.** The first run of the touched projects (core, cli, mcp, bench, scripts) in this pass failed 57 tests in 16 files: 30-second timeouts and EBUSY on temporary folders in the CLI's doctor, setup, parity, letta, operator key, review verification and TUI files, the residue check's 240-second test, Postgres's migration race at 90 seconds, a 15-second bound in setup.test.ts, and core's guard harness and dogfood report. It ran beside both erasure-residue regenerations and a test-repro run.

**Why.** Load: the machine ran those jobs and other agents' at once.

**Result.** The run after the rebase, with the regenerations done, passed 9,406 tests and failed one: `no-docker.test.ts` read a lint probe file another test had just removed; the scripts project passed alone (669). Real failures in the first run (the TUI's log verify frames and recording) were fixed.

**Consequence.** Logged once.