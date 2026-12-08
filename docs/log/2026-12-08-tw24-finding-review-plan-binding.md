---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW24
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/approvals-batch.test.ts
  - packages/core/src/plane/approvals.ts
supersedes: none
---

**What.** The review found that the batch act checked only the actor's own items against the filter, so `POST /approvals/batch` passed an unknown id, another person's item or any target straight to `Plane.promote` or `Plane.refuse`. Now every planned entry must be a pending request on an item the actor owns that the filter matches, by item and target, or nothing is written; a rewritten item still reaches the plane, refused as stale.

**Why.** A batch act decides only what a plan of its filter can have named.

**Result.** A new test covers an unknown id, a wrong target and another reviewer; the acceptance test is unchanged. The CLI now says when a plan has nothing to act on, apart from a plan that changed.

**Consequence.** None for the plane's rules; `research/results/h1-leakage.json` reran to the same sha256, de0f12d5.
