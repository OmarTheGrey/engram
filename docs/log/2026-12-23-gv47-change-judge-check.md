---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV47
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/judge-check.ts
  - packages/runner/scripts/run.ts
  - packages/runner/test/judge-check.test.ts
  - research/analysis/judge_check.py
  - research/scripts/judge_check.py
  - research/tests/test_judge_check.py
  - research/configs/judge-check.json
  - research/configs/judge-check-fixture.json
  - research/configs/judge-check-source-fixture.json
  - research/configs/judge-check-table.json
  - fixtures/cassettes/judge-check-fixture
supersedes: none
---

**What.** The runner reads a finished GateMem run a line at a time, builds the census of judged replies (deciding judge and rule scorer), draws by condition and kind at seed 20261213, and judges each drawn reply again through GateMem's judge, cached and journaled (resume, spend cap, price watch). The analysis re-derives the draw in Python, weights each stratum by its share of the run, gives kappa and agreement with the cluster bootstrap by episode, the rule beside the judge and their disagreements. The fixture joins `RUNNER_FIXTURES`.

**Why.** Card GV47: the judge checked against a rule and a second model, not against people.

**Result.** The fixture replays with zero new calls; 18 vitest and 22 pytest tests pass. Pilot-run code edited: none (run.ts gains a dispatch only). Registered bytes: presets untouched; the 14 replays and the GateMem bench unchanged.

**Consequence.** The live run waits for the paid window.
