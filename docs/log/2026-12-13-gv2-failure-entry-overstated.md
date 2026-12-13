---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/bench/open-loop.ts
supersedes: docs/log/2026-12-13-gv2-failure-harness-first-runs.md
---

**What.** The entry it supersedes said a test checks late sends; the test only asserted that no send was early, and the open loop was never tested against a real stall. The three faults it records, and their fixes, stand.

**Why.** The entry was written from what the fix intended, not from what the test asserted.

**Result.** Finding 8; a test runs the real client against a stub server that stalls synchronously for 200 ms and asserts the wait is charged to the requests that waited and the send lag stays under 25 ms.

**Consequence.** Closed in the fix pass; no measured table was taken before it.
