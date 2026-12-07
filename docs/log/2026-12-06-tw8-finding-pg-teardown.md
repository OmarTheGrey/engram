---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/global-setup.ts
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** A full run of the delegation invariant passed all 16 tests and exited 1: the embedded Postgres global teardown failed with EBUSY removing its data folder under the temporary folder.

**Why.** On Windows a Postgres child process still held a file in the folder when the teardown removed it; the machine was running other cards' suites, each with its own embedded Postgres.

**Result.** The tests' verdict is read from their count, not the exit code alone, in this card's gates.

**Consequence.** A note for the test harness: retry the removal, or leave it to the temporary folder's cleanup.
