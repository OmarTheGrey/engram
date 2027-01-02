---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV54
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/src/log/run.ts
  - packages/core/src/log/projection-verify.ts
  - packages/core/test/unit/log/cut-work.test.ts
supersedes: none
---

**What.** A rollup asks its reads' sizes once, not once for a read too large and again for each page. It tells from a row's text that no grant was used, parses a reason once, and deletes and, on Postgres, updates a page at a time. The words of the text index are compared by the page on SQLite too (GV54 item 2), and the copy they are compared with makes no index of its own. A cut, a seal too, reads SQLite's file in place.

**Why.** Each was work done twice, or a call for each read, row or word.

**Result.** The files are byte for byte what the code before wrote, held by their digests; every check is made.

**Consequence.** Mapping the file is for the run of a cut alone: if its disk fails, the process ends, and the log is left as after a crash.
