---
date: 2026-12-03
author: claude-agent
type: failure
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/test/files/conditional-delete.test.ts
  - packages/adapters/test/letta/conditional-delete.test.ts
  - packages/adapters/test/plane/conditional-purge-files.test.ts
  - packages/core/test/unit/receipt-purge-limit.test.ts
supersedes: none
---

**What.** Four new tests failed on their first run for faults in the tests, not the code.

**Why.** The hand edit replaced the first occurrence of the content, in the frontmatter's description, leaving the item unchanged; a Letta commit's paths were expected unsorted; `PURGE_CLAUSE` is not exported from `@engram/core`; a receipt comparison mixed stores with different histories.

**Result.** Each test was corrected (`replaceAll`, sorted paths, the clause's text, a narrower assertion) and passes; the code was not changed for any of them.

**Consequence.** None.
