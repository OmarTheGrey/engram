---
date: 2026-12-13
author: claude-agent
type: failure
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/count.test.ts
  - packages/runner/test/b6.test.ts
  - packages/runner/test/lint-faults.test.ts
  - packages/runner/test/x1-mem-inv.test.ts
supersedes: none
---

**What.** In the first full run of the runner, model, bench and scripts projects, ten tests in seven files, each starting `run.ts` as a subprocess, timed out at 30 seconds (two in `b6`, three in `lint-faults`, one in each other file named below).

**Why.** Machine load: the four projects ran together, and each such test spawns a Node process.

**Result.** `count.test.ts`, `b6.test.ts`, `lint-fault-set.test.ts`, `lint-faults.test.ts`, `lint-nli.test.ts`, `x1-mem-inv.test.ts` and `live.test.ts` pass alone (115 tests). None touches what card PC11 changed.

**Consequence.** The full projects were run again at the end: five of the same subprocess tests (`b6`, `count`, `lint-fault-set`, `lint-faults`) timed out again under the same load, every other test passing (2,157); they pass alone.
