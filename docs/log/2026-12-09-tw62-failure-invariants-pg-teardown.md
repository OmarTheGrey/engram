---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - "make test-invariants"
supersedes: none
---

**What.** One run of `make test-invariants` on the rebased branch passed all 53 tests in 7 files and still exited 2.

**Why.** The embedded Postgres teardown failed to remove its data folder (`EBUSY: resource busy or locked, rmdir ...\engram-pg-...\data`) while other builders' runs held the machine; Windows kept a handle open, and vitest reported the close error.

**Result.** Rerun alone: 53 passed, exit 0.

**Consequence.** None for the card; a Windows teardown race already seen by other cards under load.
