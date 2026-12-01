---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.13
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/schema.ts
supersedes: none
---

**What.** `schema.ts` still says nothing builds any of card E2.14's options.

**Why.** Every option is now built; the comment is stale.

**Result.** Not changed here: `schema.ts` changes belong to a schema card (AGENTS.md rule 5).

**Consequence.** The next schema card corrects the comment.
