---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/simulate.ts
  - packages/core/test/unit/plane/simulate.test.ts
  - packages/mcp/test/purpose.test.ts
  - packages/pi-extension/test/plane.test.ts
supersedes: none
---

**What.** The first review: one guard made with a purpose failed every later `memory_simulate` naming a preset, for the rest of the session, over MCP and in pi. The tool said to retry, which could not help.

**Why.** The card records the purpose in the workload, and the replay passed it to `Plane.guard` under a candidate that lists none, which throws. Before the card a guard recorded no step, so this was a regression, and no test held a guard step with a purpose.

**Result.** Three tests, each red first: core, an MCP client under a policy with purposes against all three presets, and a pi session with the option's purpose. The step is now denied and the report stands.

**Consequence.** A call the plane refuses before deciding must be an outcome wherever a workload can hold it.
