---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/answer-bytes.test.ts
supersedes: none
---

**What.** `memory_export` paged by item id, in the order of ids. A memory adopted between two pages has an id that sorts first, so no later page gave it and the last said it was complete; and a page whose last row was erased could not be gone on from. With `explain`, all that was left out came on every page. The review found both.

**Why.** The paging test changed nothing between its pages.

**Result.** Rows go by their first event, or its time and id where no seq is told. What was left out follows, paged; when it changed meanwhile it is said again from the start, and says so.

**Consequence.** A list read in pages is tested with a change between them.
