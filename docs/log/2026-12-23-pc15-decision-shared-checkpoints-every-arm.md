---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: PC15
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/analysis/guards.py
  - packages/runner/src/research/guard-sessions.ts
  - packages/runner/src/live.ts
supersedes: docs/log/2026-12-23-pc15-decision-filter-checks-and-shared-checkpoints.md
---

**What.** The T6 table reads every arm, baselines included, on the intersection of every arm's checkpoints, counting per arm the sessions outside it (`outside`) and what it lacks of the guards' intersection (`missing`), rather than refusing a narrower baseline. An output-filter reply replaced because its reads could not be rebuilt is no guarded read: reads 0, no time, out of the cost's denominator, counted as `unrebuilt_replies`. A Llama Guard template check names the OpenRouter pin it was taken on, which must equal the arm's. A session given twice is refused by name before any rate.

**Why.** The pre-registration says the same checkpoints; a refusal would stop the table on any partial H1 run, while the narrower set with its counts stays honest. The other three each keep a label true.

**Result.** Planted tests pass.

**Consequence.** The earlier decision's first choice is superseded; its other three stand.