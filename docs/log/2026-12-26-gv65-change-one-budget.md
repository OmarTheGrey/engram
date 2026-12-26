---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV65
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/cost.ts
  - packages/core/src/no-bypass.ts
  - packages/cli/src/hook.ts
  - packages/core/test/unit/no-bypass-budget.test.ts
  - packages/cli/test/hook-time.test.ts
  - packages/cli/src/hook-guard.ts
  - packages/core/test/unit/no-bypass-disk.test.ts
  - packages/pi-extension/test/attacks.test.ts
supersedes: none
---

**What.** The checks of a tool call, in the hooks and in pi, spend one budget, the disk included, and the hook answers before the log and in time.

**Why.** A command could outlast the hook that checked it, and so run unchecked.

**Result.** A new refusal, `engram/bypass/unread`, and a new value of a bypass's `route` in the API. A pi session refuses such a command too.

Pilot-run code edited: packages/core/src/no-bypass.ts and no-bypass/, plane.ts, plane/bypass.ts, simulate.ts, packages/server/src/contract.ts.

Registered bytes: the 19 configs of RUNNER_FIXTURES replayed from their cassettes with no miss, and GateMem's fixture run; none moved.

**Consequence.** On 26,032 calls the hooks answer as they did before the card. A hook no longer warns of a log it cannot open when it lets a call go on, since it does not open one.
