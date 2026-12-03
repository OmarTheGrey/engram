---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.3
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/knowledge.ts
  - docs/decisions/0055-lint-findings-as-a-projection.md
supersedes: none
---

**What.** Review finding E9.3-4: the supersede's slot keeps the finding's state and a fresh read-filter and proposal check, and drops the `seen` check and both version checks, with the projection's unused `other_version`.

**Why.** Any allowed change of either side closes the finding first, and an event's visibility cannot change within a call; no test could reach those checks. The access time can move: a write queued before with a later time can pass a side's ttl.

**Result.** A test queues such a write and gets one stale deny (mutant M9 killed; the state check, F3, too). ADR 0055's amendment no longer claims a version check.

**Consequence.** If wrong, a version check can be restored with no change to the answer's shape.
