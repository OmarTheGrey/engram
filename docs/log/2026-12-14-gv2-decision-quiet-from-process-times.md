---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/guard-workload.json
  - packages/core/bench/open-loop.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: docs/log/2026-12-13-gv2-decision-quiet-in-cores.md
---

**What.** Others' load is each second's sum of every process's own processor time, less the harness's process tree, followed each second (Windows' raw process counters, `/proc`, `ps`). Limits: at most 1 core on average and 2.5 in any second.

**Why.** The machine was never idle: a minute read 12.1 cores, then 7.8 (Windows servicing, Defender, the indexer, other agents). By process, the editor, an agent session and the desktop used about half a core. An outside burner lifted the mean from 5.5 to 7.2; one of the harness's own lifted only the harness's figure, by 1.0. The superseded entry's quarter core was not measured. The coordinator's decision of 2026-12-14.

**Result.** In the workload file; the burner tests hold both.

**Consequence.** A table needs the servicing finished.
