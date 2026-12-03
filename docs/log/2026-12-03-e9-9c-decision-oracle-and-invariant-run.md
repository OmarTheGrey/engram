---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.9c
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/test/property/invariants.test.ts
  - packages/core/test/unit/oracle.test.ts
  - "make test-invariants"
supersedes: none
---

**What.** The oracle gains `acceptedHoldProblem`, read from its own replay with `guardOutcome` and `screenHolds`; invariant 2 gains a fifth run, 250 cases under its own seed ("accept then grant"), after the four earlier runs, whose draws are unchanged.

**Why.** The lead-owned files take additions only. The run reuses the screen and guard runs' cases with the source pinned to an in-place semantic candidate of person:a (no restatement, hidden character or ttl), any carried grant lapsed, then the owner's grant change; an allowed change must be one the oracle permits.

**Result.** Guards: 42 refusals, 50 grants after an owner's acceptance of an unheld item, 17 after a reviewer's release, 6 removals from an owner-accepted held item. Dropping the plane's check fails the run, shrunk to a `pii: review` card-number case. `make test-invariants`: 4 files, 23 tests passed. A second reviewer is needed.

**Consequence.** None for registered presets.
