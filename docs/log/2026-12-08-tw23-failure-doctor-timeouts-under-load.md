---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW23
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - "pnpm exec vitest run --project @engram/ingest --project @engram/cli --project @engram/core --project @engram/mcp --project scripts"
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/operator-key.test.ts
supersedes: none
---

**What.** In card TW23's second review fix pass, the five project run failed three tests: two in `doctor.test.ts` and one in `operator-key.test.ts`, each at the 30 second timeout.

**Why.** Each runs `engram doctor`, whose Postgres and Letta probes start processes, while other agents and the invariant suite loaded the machine; none touches the ingest code this pass changed.

**Result.** 8,227 of 8,232 tests passed (2 skipped) in 342 files. Run alone, the two files pass.

**Consequence.** Nothing changes in the code; the full suite is read with timed-out files rerun alone, as the first review of this card did.
