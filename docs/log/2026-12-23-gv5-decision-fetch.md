---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/text-index.ts
  - packages/core/src/plane/guard.ts
supersedes: none
---

**What.** The index serves Plane.guard alone; Plane.read, by-id reads, explain-absent and the core pipeline are untouched. The fetch ranks by the number of distinct question words an item holds, ties by id, and stops at 1,000 (`retrieval.fetch` overrides it; a value not a whole number of at least 1 is refused). An item the index returns that the asker's reach does not hold (one withheld from it) is dropped and the fetch asked again for as many more. A question of stopwords alone offers every reached item.

**Why.** The card keeps Plane.read's bytes; card GV7's deadline sets the limit later. The refill keeps what a guard is offered independent of another person's withhold.

**Result.** The withheld test: with a limit of 2 the guard skips the withheld item and offers the next.

**Consequence.** Each matched word is one share of the question's words, so the score decomposes (ADR 0009).
