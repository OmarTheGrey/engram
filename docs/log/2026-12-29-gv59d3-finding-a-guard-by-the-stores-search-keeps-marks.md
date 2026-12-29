---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0077-a-store-is-asked-what-changed-before-a-read.md
  - packages/core/src/plane/store-hits.ts
supersedes: none
---

**What.** ADR 0077 said that a guard is not touched by this card. One that finds its candidates by the store's own search is: it looks at the store and keeps marks of its own.

**Why.** Its search takes the same way as a read's, so it gains the same speed. Only a guard by the text index, the default, never looks at the store.

**Result.** The ADR now says so. Nothing decided by either guard changes: the hits and their order are those of the store's search.

**Consequence.** The guard's registered service level is measured on the default and stands as it was.
