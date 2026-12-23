---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC14
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/log/2026-12-23-pc14-change-instruction-arm-harness.md
  - research/scripts/instruction_arm.py
supersedes: none
---

**What.** Three small misses. First, the harness change entry said "the 14 runner fixtures", but `RUNNER_FIXTURES` holds 16 with E1's two. The entry now says so. Second, the review's run of `pnpm exec vitest run --project @engram/runner --project scripts` had one failure, `scripts/vitest-exit-code.test.ts`: an embedded Postgres EBUSY on teardown under machine load. It passed when run alone and is unrelated to the card. Third, in the fix pass an edit script hit the trap the builder had logged: a doubled backslash in a literal here-string gave Python an invalid `newline`, and `research/scripts/instruction_arm.py` was emptied.

**Why.** A count copied before the fixture pair was added; load from other agents; the same quoting trap.

**Result.** The emptied file held no edits yet, so it was restored from git and edited again. Its size was checked after each write.

**Consequence.** None.
