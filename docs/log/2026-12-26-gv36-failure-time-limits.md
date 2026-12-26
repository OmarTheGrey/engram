---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/tui/line.test.ts
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** Three CLI test files met their time limits while other cards' suites held the machine at 90 to 100% of its CPU.

**Why.** Each was looked into rather than put down to load.

**Result.** Doctor: every run opens a Mem0 store (5.7 s here) and a Letta repository by git (6.6 s), and the cases that failed run doctor two or three times within 30 s; the new gateway check takes under a millisecond. Line mode: the case that creates a Letta store took 9.9 s alone, its files twin 0.7 s, limit 60 s. The palette case met its limit on GV34's own tree too. Alone, line passes 54 of 54 and reach 60 of 60; doctor passed 43 of 47 on a busy machine, its four misses all time limits.

**Consequence.** No limit was raised. Doctor is run again alone.