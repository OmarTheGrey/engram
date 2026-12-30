---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV72
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0079-which-text-the-plane-takes.md
  - packages/core/src/text.ts
supersedes: none
---

**What.** ADR 0079: an id is whole characters without U+0000 or U+FFFD, and content is nested at most 64 levels deep, refused at every door under one rule.

**Why.** An id is compared in JavaScript, in SQL and in a driver's bytes, which agree on no other text. Content is kept as JSON, which holds any character, so it is not refused for one.

**Result.** The first proposal left U+FFFD allowed. It is what a driver, or a decoder before the plane, makes of a lost character, so it is also the look-alike of every damaged id an older log holds. Refusing it closes both.

**Consequence.** What a log holds stays readable, and leaves with its person. A new version may keep the text it has, and nothing carries it on.
