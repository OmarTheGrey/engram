---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV54
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/calls.ts
  - packages/perf/test/run.test.ts
  - packages/pi-package/src/full-check.ts
supersedes: none
---

**What.** The call `pi/engram-full-check` of the latency suite failed once the command set pi's status line: `ctx.ui.setStatus is not a function`.

**Why.** The suite stands in for pi's screen with an object of four functions, and this was not one of them. Pi's own type requires it, so the command works in pi. The stand-in is cast, so the type check said nothing.

**Result.** The stand-in has the function. The suite's other 581 calls passed before and after.

**Consequence.** Found by the last whole run before the merge, not by the command's own test, which has a screen of its own. A card that calls more of pi's screen runs the perf project too.
