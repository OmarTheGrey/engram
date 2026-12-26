---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/plane/batch.ts
  - packages/kit/src/index.ts
  - packages/server/src/contract.ts
  - packages/core/test/db/transport.test.ts
supersedes: none
---

**What.** The branch rebased over cards GV53, GV55, GV22 and PC17, as one commit. Where GV55 changed the transport, this branch's form is kept, which carries its fix: numbered answers, holes left out, rows compared with the server's count, one monotonic deadline. A slip gives up the worker where GV55 closed the handle.

**Why.** Both cards rewrite the same two files.

**Result.** `transport-child.ts`, `transport-faults.ts` and `rows-after-failure.test.ts` are GV55's, unchanged; `transport.test.ts` differs only where a handle now connects again. In a batch, a log that cannot answer passes by the record failures card GV53 counts, since it is none. A guard refused by admission (card GV22) and one whose connection was lost keep their own words on every surface.

**Consequence.** Pilot-run code edited: as in gv21-change-review-round-2. Registered bytes: gv21-finding-registered-bytes-round-2.
