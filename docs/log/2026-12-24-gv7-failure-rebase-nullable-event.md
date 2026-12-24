---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/timing-parity.test.ts
supersedes: none
---

**What.** After the rebase on card GV8, make lint failed in tsc: GV8's timing parity property destructured a guard's event, which card GV7 made nullable (a guard cut at the lock records none).

**Why.** The two cards were built at once; GV8's test was written against a guard that always had an event.

**Result.** The test's helper throws on a guard with no event (its guards carry no deadline, so none is cut at the lock); make lint passes.

**Consequence.** None.
