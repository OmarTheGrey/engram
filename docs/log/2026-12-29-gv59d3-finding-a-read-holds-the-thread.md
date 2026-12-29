---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - docs/decisions/0077-a-store-is-asked-what-changed-before-a-read.md
supersedes: none
---

**What.** While a server reads a store of 10,000 files again, nothing else is answered for up to 51 milliseconds at a time.

**Why.** The check itself gives way every few milliseconds; its longest stretch was 16. What does not is Plane.read, which runs for about 40 in one piece at that size.

**Result.** The orchestrating session accepted it, once in ten minutes. Splitting Plane.read is left to a later slice of card GV59.

**Consequence.** The aim of 20 milliseconds on a serving thread is not met by a read over a large store, with or without this card.
