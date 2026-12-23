---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC15
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - scripts/test/vitest-exit-code.test.ts
supersedes: none
---

**What.** In the fix pass's full run of the runner and scripts projects, `scripts/test/vitest-exit-code.test.ts` failed one case after 50 seconds: its embedded Postgres child could not remove its data folder on close (EBUSY, rmdir in the temp folder). The same run passed 1,623 other tests; the earlier full run of the fix pass passed all 1,624.

**Why.** Load: other agents ran suites on the machine at the same time, and Windows held a lock on the folder; nothing in this card touches that test or core's global setup.

**Result.** Rerun alone: 2 of 2 passed, exit 0.

**Consequence.** None for the card.
