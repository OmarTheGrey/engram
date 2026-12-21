---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/digest-key.ts
  - packages/core/src/events.ts
  - packages/core/test/unit/plane/digest-refill.test.ts
supersedes: none
---

**What.** The projection's head counts the rows holding no content digest (`unkeyed`), and a partial index (`items_unkeyed`) finds them. A handle that opens the key fills them: all of them when it keeps the log's key (`keepDigestKey`, as the workspace opener does after attaching the operator key), and up to 500 in the transaction of each append it makes, under the log's lock. Each handle reads on from where it stopped, so a row it cannot open is read once.

**Why.** The review's finding 3: the opener migrates before it attaches the operator key, so a wrapped key left every digest null for good. Filling under the append's lock needs no lock of its own and costs nothing on a log with none missing; read-only handles never fill.

**Result.** `digest-refill.test.ts` fails on the code before this pass and passes on both backends.

**Consequence.** None.
