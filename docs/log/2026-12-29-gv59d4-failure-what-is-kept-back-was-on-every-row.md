---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/reached.ts
  - packages/core/test/property/whole-log-answers.test.ts
supersedes: none
---

**What.** Each item an answer read carried its owner's whole list of withholds, also outside the owner's own scope, where a withhold keeps nothing.

**Why.** The rows were counted and their width was not. The review timed it: 2,000 items of a team, 1,000 withholds of their owner elsewhere, and the sources took 4.5 s where they took 76 ms, in 187 MB. A teammate could also tell from the time how much the owner keeps back.

**Result.** What an owner withholds comes in a fixed width, and only for an item in the owner's own scope. A test asks with no withhold and with 1,000, in both scopes, and holds the characters that leave the database and the time to each other.

**Consequence.** A test of hidden work counts characters and time beside rows and statements.
