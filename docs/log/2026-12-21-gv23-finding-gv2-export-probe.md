---
date: 2026-12-21
author: claude-orchestrator
type: finding
card: GV23
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - docs/tasks/GV2.md
  - packages/server/src/export.ts
supersedes: none
---

**What.** Card GV2's paired export probe (`packages/core/bench/guard.ts`, the pairs with the export on and off) times each guard from the request sent to the answer arrived. Card GV23 first added the five stage spans to every flush, on the response path; its fix pass moves the flush after the answer.

**Why.** GV2.md says the decision export's cost is measured by a paired probe.

**Result.** The probe still measures what GV2.md says, the export's cost to a guard's answer, which is now near nothing by design: the flush's work, the stage spans included, runs after the answer and shows only as it delays a following request under load, which the probe's one-at-a-time pairs rarely see. The harness gained `later` on its export wrapper. No measurement was run.

**Consequence.** GV2's table, when run, should read the probe as the asker's cost, not the export's CPU.
