---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - "pnpm exec vitest run --project @engram/runner --project scripts"
  - packages/runner/test/lint-fault-set.test.ts
  - packages/runner/test/count.test.ts
  - packages/runner/test/lint-faults.test.ts
  - packages/runner/test/b6.test.ts
  - packages/runner/test/b3.test.ts
supersedes: none
---

**What.** In the first fix pass (2026-12-14), the full runner and scripts run failed five subprocess tests at about 31 seconds: lint-fault-set, count, lint-faults, b6 and b3. It went unlogged then.

**Why.** Load: other agents ran on the machine, and each of these tests spawns `run.ts` under a 30-second limit. None touches the converter or the analysis.

**Result.** Run alone then, the five files passed, 64 of 64 tests. In this second pass the full run passed outright before the rebase (1,592 tests, exit 0); after it, with a power simulation beside it, b3 (300 seconds), lint-fault-set and lint-faults timed out, exit 1, and alone passed, 41 of 41.

**Consequence.** None for this card.
