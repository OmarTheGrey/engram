---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/pi-package/test/unit/guard.test.ts
  - packages/pi-package/src/extension.ts
  - packages/mcp/skill/engram/references/loops.md
supersedes: none
---

**What.** On resuming the card after the connection was cut, a reread of the branch found two faults its passing tests had not. The pi package's wiring of the profile's guard into the session was tested only as pure functions, so deleting it from `src/extension.ts` failed nothing. The skill's new section on harness guards had been put in the middle of card GV7's deadline section, taking its last example.

**Why.** The card shows itself by a pi session under the Govern profile; the first pass tested the extension's option and the package's settings apart.

**Result.** `guard.test.ts` runs the package's own extension in a real pi session under the profile, its default deadline and `ENGRAM_GUARD=off`; with the wiring deleted, two of its three tests fail. The skill's example is back in its section.

**Consequence.** None for the code.
