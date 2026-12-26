---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/supersede.test.ts
supersedes: none
---

**What.** From 12:00 UTC on 2026-12-25, supersede.test.ts's authenticated session failed on every branch: its key expired then, and the MCP transport judges a key at the wall clock, not an injected one. It failed alone as well as in the full run, in one second, so it was not load.

**Why.** The test wrote a near date where only "not expired" was meant.

**Result.** The key now expires in 2099, the same lines card GV22 wrote on its branch, taken here because this card merges first. To look for others, the 64 test files holding a date from 2026-12-25 to the end of February 2027 ran with every process's clock 45 days ahead: 910 tests passed. As a control, a clock past 2099 fails the repaired test.

**Consequence.** A test judged at the wall clock uses a far date.
