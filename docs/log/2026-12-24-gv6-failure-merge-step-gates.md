---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/tests/test_crosswalk.py
  - packages/core/test/property/cedar.test.ts
  - packages/core/test/unit/log/attestations.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** Two gates failed at GV6's merge, on its head rebased onto GV32's (no conflict). `uv run pytest research/tests` failed one test, `test_every_test_the_committed_crosswalk_names_is_evidence`: the crosswalk named the determinism test by its old title. The `@engram/core` project failed four files on timeouts, with other agents running: cedar.test.ts and attestations.test.ts (30 seconds), guard-plans.test.ts (Postgres cancelled ANALYZE at 30 seconds) and guard-harness.test.ts (300 seconds).

**Why.** The builder ran only `test_durability.py` of research/tests, so the renamed test went unseen. The timeouts are load: the same four files passed alone, one at a time.

**Result.** The crosswalk fixed (decision and measurement entries of the same date) and research/tests' crosswalk, register, ledger and page tests pass; the full core run passed 6388, failed 4 and skipped 1, and the four passed alone.

**Consequence.** A merge step runs the whole of research/tests when a test title changes.
