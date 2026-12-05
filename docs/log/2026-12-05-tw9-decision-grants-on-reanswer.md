---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
  - packages/core/src/plane/write.ts
  - packages/core/test/unit/twin/interview-review.test.ts
supersedes: none
---

**What.** A re-answer in the same words writes nothing (outcome `unchanged`); in other words it still carries no grant, and the plane's write reason now says so for any owner's rewrite that drops a grant.

**Why.** Review finding 1: a grant vanished silently, even for identical text. Carrying a grant over new words would share words nobody consented to (ADR 0021, D4); not saying so left Sam's loss unexplained.

**Result.** `answerInterview` compares values first. Before an answer, every surface shows who reads it now (the owner always sees the grantees; the MCP tool shows no values). After, `dropped` names them, and `judgeWrite` appends "this version does not carry N live grants of version V", with no grantee or content, when the item's owner rewrites it dropping an unexpired grant.

**Consequence.** An owner's rewrite that drops a live grant on any surface explains itself too; every other write's reason is unchanged.
