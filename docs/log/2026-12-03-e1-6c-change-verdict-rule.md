---
date: 2026-12-03
author: claude-agent
type: change
card: E1.6c
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/verify.ts
  - packages/core/test/unit/log/attacks.test.ts
  - packages/core/test/unit/log/chain.test.ts
  - packages/core/test/property/chain.test.ts
supersedes: none
---

**What.** `verifyChain` answers OK only when a checkpoint held outside the log, signed and verified under the pinned key, covers the whole chain; a signed checkpoint stored in the log at the head now gives UNSIGNED, with a note naming why.

**Why.** Finding RDV-2: a log cut back to a signed checkpoint stored in it, the later ones dropped and `chain_head` reset, verified OK under the pinned key.

**Result.** Reproduced first as a failing test on SQLite and embedded Postgres (`attacks.test.ts`, "card E1.6c": 6 failed, OK where UNSIGNED was expected), then passing: the cut log is UNSIGNED, and FAILED at `held` ("its tail was cut") against the later checkpoint kept outside. Mutant (the old rule restored): the 6 new tests fail. The ninth invariant's test now gives its held checkpoint for OK.

**Consequence.** Exit 0 now means what AGENTS.md said it meant. Exit codes stay 0, 1 and 3.
