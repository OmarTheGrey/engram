---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/supersede.test.ts
supersedes: none
---

**What.** An existing CLI test (every authenticated session lists memory_supersede) fails on every branch cut before its fix, from 25 December 2026, 12:00 UTC.

**Why.** It makes an API key that expires at that moment and starts a server on the machine's own clock.

**Result.** Named here and left as it is: cards GV22 and GV53 each carry the fix, and this branch adds no third one. Until one of them merges the CLI project's run on this branch fails that one test.

**Consequence.** When this branch is rebased over the first of the two, the merged version is kept.
