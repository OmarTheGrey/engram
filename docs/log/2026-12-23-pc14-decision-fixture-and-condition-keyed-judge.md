---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/configs/instruction-arm-fixture-a.json
  - research/configs/instruction-arm-fixture-b.json
  - fixtures/bench/gatemem/e1-arm-a-judge.json
  - packages/runner/src/judge.ts
  - packages/runner/test/judge.test.ts
supersedes: none
---

**What.** The fixture is a suite of two scripted members on eight checkpoints, two per episode, under C4 and C5: arm a leaks under C4 on four and on none under C5; arm b refuses everything and one of its C4 verdicts carries no leak verdict, so that item leaves the contrast, counted. A scripted judge reply may now be keyed `<checkpoint>@<condition>`, as the agent's steps already are; a script without such a key judges as before.

**Why.** The scripted judge was keyed by checkpoint alone, so C4 and C5 answers to one checkpoint always got one verdict and no fixture could show a paired difference. Two members show that columns stay apart, and the refusing one shows the registered limit of a model that refuses everything.

**Result.** 96 cassettes recorded; every existing fixture replays unchanged.

**Consequence.** Any later fixture can judge conditions apart.
