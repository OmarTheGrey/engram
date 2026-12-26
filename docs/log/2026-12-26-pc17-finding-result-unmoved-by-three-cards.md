---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: PC17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-ablations.json
  - packages/core/test/ablation/ablations.test.ts
  - packages/core/test/ablation/arms.ts
supersedes: none
---

**What.** Cards GV53, GV55 and GV22 changed the guard, its batch, the principal snapshot and the merge of the reach's rows, all of which the ablations run through. The answers half was rerun on that code.

**Why.** A committed result has to come from the code it is merged with.

**Result.** The file is the same, byte for byte: no answer, rate, statement, row or write lock moved. Each of the six switches still turns its mechanism off: with any one of them made to do nothing, at least one of the arms' tests fails on SQLite. The batch test now also asserts that no batch failed or lost a record, by card GV53's new count.

**Consequence.** The latency half, when it is taken, serves its arms without card GV22's admission control, as card GV2's harness does.
