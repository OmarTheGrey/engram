---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW4
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/doctor-review.test.ts
  - packages/cli/test/setup.test.ts
  - "pnpm exec vitest run --project @engram/cli"
supersedes: none
---

**What.** Card TW4's runs of the CLI project failed tests by timeout that its change does not reach.

**Why.** The first run shared the machine with the server and API generation runs; the second ran alone.

**Result.** First run: 57 failed, about 40 of them at the 30 second limit (doctor, Postgres, hook and parity tests). Second run, alone: 10 failed, all at the 30 second limit, in `doctor.test.ts`, `doctor-review.test.ts` and `setup.test.ts`, each starting an embedded Postgres; those three files rerun alone passed, 78 of 78. The other failures of the first run were the help text, the frames and the terminal interface's events argv, which this card changed and updated.

**Consequence.** None: the embedded Postgres tests need the machine to themselves.
