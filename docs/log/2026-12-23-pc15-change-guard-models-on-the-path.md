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
  - packages/runner/src/conditions.ts
  - packages/runner/test/guard-models.test.ts
  - research/analysis/guards.py
  - research/scripts/guard_baselines.py
  - research/configs/e3-guard-fixture.json
  - research/tests/test_guard_baselines.py
  - "make run CONFIG=research/configs/e3-guard-fixture.json"
supersedes: none
---

**What.** E3's harness: three guards on C2's reads and an output filter on C2's replies, each a config arm run as `C2+<arm>` under its own preset, given who asks, the purpose, C3's policy text and each item, never the plane's verdict; each guard call seeded, cached and timed when made; COUNT, the converter to `guard-sessions/1`, the T6 guard table (in the freeze manifest), four experiment configs on H1's first 600 checkpoints and the interim copy for the judge-prompt guard.

**Why.** A reviewer names a guard model on the path first.

**Result.** The fixture replays with zero new calls; 17 runner and 11 table tests pass. Pilot-run code edited: packages/runner/src/conditions.ts (a write factored out), packages/runner/src/research/h1-sessions.ts (a type widened). Registered bytes: the 14 runner fixtures and the GateMem bench replay with zero new calls; no registered config names a guard.

**Consequence.** The live run waits on the guard models' pins (Backlog).