---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW25
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/runner/src/extract.ts
  - packages/runner/test/extract.test.ts
supersedes: none
---

**What.** The extraction run checked duplicates before card TW7's slot proposal, so a keyed refinement was dropped as a near duplicate of the value its slot held.

**Why.** The review probed "Send me the weekly status report every Friday afternoon." held and the same sentence with "by email." extracted under the same key.

**Result.** The candidate landed as `duplicate` and no update was proposed. A keyed candidate near a held value now goes to `proposeFact`, which proposes `update` (the new test, write allowed) and still aborts an equal value as `unchanged`. Strict duplicates and unkeyed near duplicates are dropped as before.

**Consequence.** The near-duplicate lint is a repeat test for unkeyed memories only; a slot's own rules decide keyed ones.
