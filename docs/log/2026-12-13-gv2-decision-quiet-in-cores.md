---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/guard-workload.json
  - packages/core/bench/open-loop.ts
  - packages/core/bench/guard.ts
supersedes: docs/log/2026-12-13-gv2-decision-quiet-machine-and-reference-machine.md
---

**What.** Quiet is the CPU of every process but the harness and its descendants, sampled each second, in cores: at most 0.5 cores on average and 2 cores in any second, over 10 seconds before a run and through it. The count of node processes is dropped. Each cell records the figures.

**Why.** The node count was failed by the launcher's own siblings, and an all-core share of 10 percent let three of 32 cores be busy. Half a core on average, or two in a second, is enough to contend for the server's core and the memory bus, and more than an idle desktop uses. The coordinator's decision, on the lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** In the workload file.

**Consequence.** An agent can launch a quiet run.
