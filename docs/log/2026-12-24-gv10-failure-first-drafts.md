---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/clearance.test.ts
  - packages/core/test/unit/policy/clearance.test.ts
  - packages/core/src/policy/diff.ts
supersedes: none
---

**What.** Four things failed on the way. The property's first draft planted procedural items with text content, which the schema refuses (a procedure is a record); it now draws episodic and semantic items. A unit expectation had a legal member not reach her own team's granted item. The reach-per-category widening first walked every declared category, so a policy without categories reported each purpose twice. The diff test first moved a default from `health` to `general` where a clearance reached both, so nothing widened.

**Why.** Test construction and one over-wide loop.

**Result.** Each fixed; the widening now walks `*` and the categories a reach entry names.

**Consequence.** None beyond the fixes.
