---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV65
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/paths.ts
  - packages/core/test/unit/no-bypass-disk.test.ts
  - packages/cli/test/hook-time.test.ts
supersedes: none
---

**What.** The budget did not count the disk, and a command of 65 characters still outlasted the hook: 80 seconds.

**Why.** The check looked up every path a call names. A path on a host that does not answer took 21 seconds. Each path of a tool call was looked up again for each guarded file, some 790 questions, so 150 paths took 85 seconds and a patch of 150 files 78; large honest patches met this too. A shell command that begins like a path was read as one path of its whole length. The review found all three, older than this card.

**Result.** No other host is asked, a call's checks share the disk's answers and one budget, and a shell's command is no path. The review's commands are tests.

**Consequence.** The first form of this card claimed an answer in time that it did not give.
