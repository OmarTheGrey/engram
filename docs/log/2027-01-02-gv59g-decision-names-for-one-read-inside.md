---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV59
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0024-db-backends-synchronous-contract.md
  - packages/core/test/db/kept-plans.test.ts
supersedes: none
---

**What.** The read of what a guard returns is named, inside the transaction. Card GV59d5 had left it unnamed (docs/log/2026-12-29-gv59d5-finding-the-second-exchange-could-be-kept-too.md).

**Why.** Its planning took 1.2 ms of a guard, twice its running. GV59d5 saw that undoing it meant making the whole decision again.

**Result.** It need not. Sent after a savepoint, a name the session turns out not to have is undone alone, and the read asked again unnamed in one exchange more, once in a handle's life. Nothing has been decided twice. Not taken: asking the session with the begin which names it has, one more statement at every guard; and names for the record's writes, since one lost there would fail the commit's batch.

**Consequence.** ADR 0024 is amended, for the orchestrating session to review.
