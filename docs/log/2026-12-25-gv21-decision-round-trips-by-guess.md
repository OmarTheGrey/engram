---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV21
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/plane/prefetch.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/bench/guard-round-trips.test.ts
supersedes: none
---

**What.** Three round trips by holding and guessing, not by rewriting the guard's statements as common table expressions: inside a transaction every write, savepoint and release is held and sent with the next read; a warm guard on the text index resolves its held principal snapshot under the lock (`lockedGuard`) and sends, with the begin, the very statements it will run, their parameters guessed from the head this handle last saw. An answer goes only to an identical statement with no write to its tables since.

**Why.** Merged statements would change the plane's statement texts, which GUARD_PATH plans and card GV3's oracle checks; guessing leaves each as it was, so a wrong guess costs a round trip, never an answer. A served log's only writer guesses right.

**Result.** Three round trips on warm guards; answers byte-equal to those without.

**Consequence.** Store search guards and first guards take more (`docs/postgres.md`).
