---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - research/configs/gate-mutation-audit.json
supersedes: none
---

**What.** The gate mutation audit's row refused to run twice: first because tracked docs had uncommitted edits (its guard), then because invariant 1's test was red on the unmutated code.

**Why.** The fix pass added `Plane.seeConsent`, and invariant 1's surface test requires every Plane method to be classified; the classification list, run only under `make test-invariants`, was not updated.

**Result.** `seeConsent` is classified, and the test now checks that an outsider's seen mark of the owner's opt-out answers as for an unknown id, naming no scope and leaking nothing. The audit then ran green with main's bytes, 842da604.

**Consequence.** `make test-invariants` runs before a row is rerun.
