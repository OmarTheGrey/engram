---
date: 2026-12-03
author: claude-agent
type: change
card: E8.7
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/core/test/unit/plane/findings-review.test.ts
supersedes: none
---

**What.** A stale resolve's deny is recorded under the finding's own scope, not the item's scope at the time of the slot.

**Why.** Verification finding V-1: raced by the owner's move, the deny named the move's destination, a scope the resolver cannot read and whose event it never sees.

**Result.** The race test (omar's move queued, then ada's retire) answers `scope_to: team:platform` and no `person:omar` anywhere; with the old scope the test fails. The resolver now sees its own deny on its timeline.

**Consequence.** ADR 0055 decision 4 names it.
