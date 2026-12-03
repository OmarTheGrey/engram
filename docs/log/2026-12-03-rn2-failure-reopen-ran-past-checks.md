---
date: 2026-12-03
author: claude-agent
type: failure
card: RN2
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/durable/run.ts
  - packages/runner/test/durable.test.ts
supersedes: none
---

**What.** The first durable runner let every unfinished task resume at once after a reopen, past the width and past the spend checks (review finding RN2-1, critical).

**Why.** It checked the journal once per unfinished task, back to back with no spend between, so N checks answered as one; the first wait then started Pi Durable's scheduler, which reserves every ready task in one pass. Its own test planted a single task, where one check and one session coincide.

**Result.** The review's probe, three pending tasks under a ceiling of 0.015: the default runner ran 1 session and 2 calls and stopped; the durable runner ran 3 sessions and 6 calls and reported no stop. The same under the cap. Run against the old runner, six of the fix pass's new tests fail.

**Consequence.** Fixed in the same PR (`docs/log/2026-12-03-rn2-decision-restart-reenters-window.md`).
