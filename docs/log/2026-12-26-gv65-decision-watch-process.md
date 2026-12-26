---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV65
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/hook-guard.ts
  - packages/cli/test/hook-guard.test.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** The hook refuses a call at two thirds of its installed timeout, from a process of its own.

**Why.** Counting bounds what is known. A mapped drive that does not answer is not, and there the harness is about to give up, which on some lets the call through. ADR 0014 refused a clock for blocking honest work on a slow machine; at 40 of 60 seconds that work is lost either way. A worker thread was decided first, and does not do: Node waits for a thread inside a disk call before the process ends, so the hook answered at 1 second and ended at 21.

**Result.** With the deciding process stuck, looping or dead, the tests get a refusal and an ended hook. It costs about 150 ms on 5.7 seconds.

**Consequence.** pi has no such clock: a stuck check there is a stall.
