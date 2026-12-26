---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/server/test/leakage.test.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** With up to ten agents on the machine (CPU at 100 percent), whole-project runs failed on time limits: in the CLI project `doctor`, `parity`, `review-verification`, `operator-key`, `doctor-review` and the TUI's `reach`, `screens`, `twin`, `line` and `snippets`; the server's `leakage`; and on Postgres core's `guard-harness` (a DROP DATABASE took over five minutes) and the delegation invariant.

**Why.** `engram doctor` alone took 50 seconds then, against a 30-second limit.

**Result.** Each file still failing in the last whole run passes alone at its own limit. No limit was raised.

**Consequence.** Heavy gates now go through a shared queue of three slots.
