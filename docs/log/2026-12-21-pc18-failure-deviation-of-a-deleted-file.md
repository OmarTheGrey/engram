---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - scripts/check-log.ts
  - research/scripts/consolidate_log.py
  - docs/conventions/documentation.md
supersedes: none
---

**What.** A deviation that deletes a covered file could not pass `make lint-docs`: the log checker and the consolidation required every declared path to exist.

**Why.** The third pass checked each `deviation:` path against the tree only, and a deleted file is gone from it.

**Result.** A declared path passes when it exists or when the freeze milestone (`research/configs/freeze/prereg-interim.json`) lists it, whole or by its file; the convention says so. Tested in `scripts/test/check-log.test.ts` and `research/tests/test_consolidate.py`, failing on the old code.

**Consequence.** Every kind of change to a covered file can be recorded as a deviation.
