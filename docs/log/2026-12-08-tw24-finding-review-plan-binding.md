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

**What.** The review found that the batch act checked only the actor's own items against the filter, so `POST /approvals/batch` passed an unknown id, another person's item or any target straight to `Plane.promote` or `Plane.refuse`. The plane still decided each, but the route could bulk-decide up to 500 arbitrary requests. Now every planned entry must be a pending request on an item the actor owns that the filter matches, by item and target, or the call is refused before anything is written; its version is still left to the plane, so a rewritten item is refused as stale, its own event.

**Why.** A batch act decides only what a plan of its filter can have named.

**Result.** A new test covers an unknown id, a wrong target and another reviewer; the acceptance test is unchanged. The CLI now says when a plan has nothing to act on, apart from a plan that changed.

**Consequence.** None for the plane's rules; `research/results/h1-leakage.json` reran to the same sha256, de0f12d5.
