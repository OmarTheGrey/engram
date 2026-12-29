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
supersedes: none
---

**What.** The first read after an offboarding or a rebuild is slow, whoever makes it.

**Why.** Both take every mark away, so the store is read whole once. A reader who may see nothing of the erased person still waits.

**Result.** The wait tells that one of the two happened, and not of whom or where. It is accepted and written in ADR 0077. A server under the noninterference option lists its store whole before every read, so there it tells nothing.

**Consequence.** Reading the store again inside the erasure would hide it, at the cost of an erasure that takes seconds longer.
