---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/projection-verify.ts
  - packages/core/test/unit/log/projection-verify.test.ts
  - "make speed ENTRY=\"cli/log verify#projection\" BACKEND=postgres"
supersedes: none
---

**What.** The projection's check reads the text index's postings on Postgres by the page, in the order of their key, and each item's stored digest with its row.

**Why.** It asked for each posting, and for each digest, in a statement of its own: some fifty thousand exchanges with the server on the baseline's log.

**Result.** With the replay that holds its rows, the check went from 22 seconds to 4.5 on a busy PC, and from 6.5 to 3.2 on SQLite, where a statement is a call and nothing of the postings changed. The first difference named is the one named before, held by a test on postings damaged both ways, among words whose order by bytes is not JavaScript's.

**Consequence.** Every cut runs the same check, so a rollup and a seal gain on Postgres too.
