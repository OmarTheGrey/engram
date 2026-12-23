---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/explain-absent.ts
  - packages/mcp/skill/engram/references/loops.md
supersedes: none
---

**What.** Two points of the review left as they are. First, outside shred an explanation row of a guard on the index keeps the question words an item matched; they are words of that item's content too, and the rows of items not erased outlive the asker's offboarding. Only the reader sees them, so the exposure is its own. Second, explain-absent and memory_why_not judge the plain read's substring match, so for a guard on the index they can say a read returns an item the guard never offered (a word inside a longer word).

**Why.** Both are stated limits rather than defects of the card: the first holds no word the reader was not shown, the second is a different read.

**Result.** The skill says the second; the first is recorded here.

**Consequence.** A why-not for the index's match belongs with card GV7's fetch work.
