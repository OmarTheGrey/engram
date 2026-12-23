---
date: 2026-12-23
author: claude-orchestrator
type: change
card: PC15
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/guard-models.ts
  - packages/runner/src/config.ts
  - packages/runner/src/live.ts
  - packages/runner/src/count.ts
  - packages/runner/src/research/guard-sessions.ts
  - research/analysis/guards.py
  - packages/runner/test/guard-models.test.ts
  - research/tests/test_guard_baselines.py
  - "make run CONFIG=research/configs/e3-guard-fixture.json"
supersedes: none
---

**What.** The review's fix pass. Blocking: the T6 table reads every arm on the checkpoints every guard covers; each guard item carries its scope; the output filter replays only calls pi ran and fails closed, counted, when its rebuild differs from C2's recorded memory, with the `replies` path tested; Llama Guard has no system prompt and its live run waits on a template check. Also: a repeated guard request is marked and costed once; COUNT's guard calls are labelled an estimate; the replies index keeps only what the filter needs; the latency label says T7 waits on GV2.

**Why.** The four findings of this date.

**Result.** 24 runner and 14 table tests pass. Pilot-run code edited: none. Registered bytes: no registered config names a guard; the 14 runner fixtures and the GateMem bench replay with zero new calls.

**Consequence.** Backlog unchanged but for the template check.
