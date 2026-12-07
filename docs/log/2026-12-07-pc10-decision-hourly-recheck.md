---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/price-check.ts
  - packages/runner/src/journal.ts
  - packages/runner/scripts/run.ts
  - packages/runner/test/pc10-price-watch.test.ts
supersedes: none
---

**What.** A live GateMem, MEM-INV-Bench or LongMemEval session run checks its pinned prices again before a session once an hour has passed since the last check (`PriceWatch`, clock injected); a change stops the run as the spend cap does, its rows kept, `summary.json` recording the stop, exit 5.

**Why.** The review: a multi-day H1 run was checked only at start.

**Result.** `SessionSink.proceed()` is now asynchronous and checks prices after the cap; `Stopped` gains `price changed`; a shard prints its own message. A resume's start check refuses until the record is updated. Lint and fault-set runs keep the start check only. In-process test: the faux model, a clock one hour a row, a stop before session 3 with two rows, the resume refused, then finished once the price matches.

**Consequence.** AGENTS.md documents exit 5.
