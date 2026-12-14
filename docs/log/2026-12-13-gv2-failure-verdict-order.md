---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/scripts/perf_budget.py
  - research/tests/test_perf_budget.py
supersedes: none
---

**What.** The script checked quiet before overload, so at 100,000 items both backends said "not judged: the machine was not quiet" for runs that overloaded at 20 guards a second against a capacity of about 1.4.

**Why.** The verdict's branches were ordered by convenience, not by what a loaded machine can explain.

**Result.** Finding 2; overload, errors and a probe that breaks the level now come first, and a test holds it.

**Consequence.** Closed in the fix pass; no measured table was taken before it.
