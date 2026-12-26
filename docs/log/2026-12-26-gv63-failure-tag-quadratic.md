---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV63
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/tag/src/openers.ts
  - packages/tag/test/openers.test.ts
  - docs/tasks/GV63.md
supersedes: none
---

**What.** One message of `<` and spaces held the process that defused it for seconds.

**Why.** The memory tag's patterns tried every way to split a run of spaces, so their work grew with its square: 47, 185 and 713 ms for 5,000, 10,000 and 20,000 spaces. The pi extension and the AI SDK middleware run them over whole prompts. The review of card GV36 found it.

**Result.** One scan reads back from each `engram` instead, its steps counted and in proportion to the text. Its output equals the old patterns' on 60,000 generated texts and on every UTF-16 unit; the old module and the new agree on 11,968 text files of the repository.

**Consequence.** One scan serves the pi path, the AI SDK and, once both cards are in, the gateway. An opener split further apart than 64 characters is now defused in the AI SDK too.
