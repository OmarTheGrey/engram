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
  - packages/core/test/unit/plane/cross-handle.test.ts
  - packages/core/test/unit/plane/erasure-gaps.test.ts
supersedes: none
---

**What.** The whole core and scripts run failed 43 tests in 16 files, 39 of them on their timeouts, while Windows servicing took 6 to 12 cores: among them `test/db/contract.test.ts`, `test/unit/plane/cross-handle.test.ts`, `cross-handle-verify.test.ts`, `erasure-gaps.test.ts`, `crash-windows.test.ts`, `read-time.test.ts`, `trust-cross-handle.test.ts`, `consent-cross-handle.test.ts`, `test/unit/receipt.test.ts`, `test/unit/log/attacks.test.ts`, `test/unit/twin/temporal.test.ts` and the harness's identity test, which hashed the plane twice in 89 seconds.

**Why.** Load: every file passes alone.

**Result.** Each of the 16 files passed run alone, one at a time; the identity's hashes are now computed once a process.

**Consequence.** None.
