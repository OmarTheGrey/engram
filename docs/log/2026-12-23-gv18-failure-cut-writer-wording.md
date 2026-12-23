---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/log.ts
  - packages/cli/test/log-cut.test.ts
supersedes: none
---

**What.** Two misses in the second pass's cut writer. A failed removal of the temporary name after a successful link (EBUSY under an antivirus scan) surfaced after the commit as a bare error. And `leftoverCuts` told the operator to rename a leftover onto a name that already held a file (a crash between link and removal on POSIX), and called another process's cut in progress a crash leftover.

**Why.** The pass tested the link refusing a taken name and a crash leftover alone, not the step after the link nor two names at once.

**Result.** `commit` returns a note the command prints, the cut standing; `leftoverCuts` says when the final name holds a file and when the temporary name's process still runs. Two tests, the removal injected to fail.

**Consequence.** None beyond the wording; the files and the log are unchanged.
