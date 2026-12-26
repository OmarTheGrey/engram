---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: PC17
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - packages/core/test/db/embedded-postgres.ts
  - scripts/test/vitest-exit-code.test.ts
supersedes: none
---

**What.** The scripts project exited 1 at the rebased head: `vitest-exit-code.test.ts` starts a nested run with the embedded Postgres, whose test passed and whose teardown then failed with EBUSY on the server's folder. Run alone it failed once more, then passed twice.

**Why.** The library deletes the folder once, as the server stops, while Windows may still hold a file in it. Card PC15 logged the same on 2026-12-23. It is no time limit, and nothing in this card touches that helper.

**Result.** Card GV21's branch already waits and tries again (commit 27e096796), so no second fix is written here.

**Consequence.** Until card GV21 merges, any run that starts the embedded server may exit 1 with every test passed. The core project is one of them.
