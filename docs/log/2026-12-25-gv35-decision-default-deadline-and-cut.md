---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/pi-package/profiles/session.json
  - packages/pi-package/src/config.ts
  - packages/kit/src/index.ts
  - packages/ai-sdk/src/index.ts
supersedes: none
---

**What.** The Govern profile's deadline is 50 ms, the guard's default cap. A cut at the fetch or rank gives the shorter context the guard returned. A lock cut gives no context: the kit answers an `UndecidedRecall`, the middleware inserts nothing, the recall tool answers a line naming the deadline and rule, pi shows the model nothing, tells the person in a notice and records no step. Nothing ever reads again without the guard, and a guard that fails throws, as a read did.

**Why.** "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me" (the lead, 2026-12-03). 50 ms is the plan's whole budget (section 5); plan rules 3 and 4 forbid an unguarded read. Throwing keeps failures visible.

**Result.** Each case has a test on every caller.

**Consequence.** An application preferring an answer without memory catches the error itself.
