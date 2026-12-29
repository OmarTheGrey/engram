---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0024-db-backends-synchronous-contract.md
  - packages/core/src/db/postgres.ts
  - packages/core/test/db/kept-plans.test.ts
supersedes: none
---

**What.** On Postgres the session keeps the plans of the reads a guard sends with its transaction's begin, and of nothing else.

**Why.** Each guard had them planned again, for longer than they ran. Names were off for poolers in transaction mode, and an operator may run one without saying so.

**Result.** A name is a digest of its text, so a session has that text under it or answers with an error. Three errors mean the session is another. They come before anything is written: the begin is undone and sent once more unnamed, and the handle names nothing more. The scope lists became one parameter, so texts are few, and a session keeps at most 64.

**Consequence.** No setting is asked of an operator. ADR 0024 is amended. The read of the items a guard returns, in its second exchange, is still planned each time: about 2 ms.
