---
date: 2026-12-14
author: claude-orchestrator
type: change
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/open-loop.ts
  - packages/core/bench/guard.ts
  - research/scripts/perf_budget.py
  - research/configs/guard-workload.json
  - packages/core/test/bench/guard-harness.test.ts
  - research/tests/test_perf_budget.py
supersedes: none
---

**What.** The second fix pass closes its six findings: (1) quiet from per-process times less the harness's followed tree (`open-loop.ts`), limits set again; (2) a recorded identity of ten parts, each apart, in the header and every cell's end record, checked by the part record and the script (`guard.ts`, `perf_budget.py`); (3) a cell's runs and end record in one synced append, a resume dropping a cell cut short and a torn line; (4) a probe's miss only when it ran quiet or is twice past the limit; (5) capacity indicative, with its guards, runs and the next rate's label, and a warning; (6) a 30-second request timeout, recorded abandoned, and an honest estimate at 100,000 items.

**Why.** The second independent review of 2026-12-14.

**Result.** Pilot-run code edited: none. Registered bytes: `make perf-budget` reproduces the committed result.

**Consequence.** No measured table yet.
