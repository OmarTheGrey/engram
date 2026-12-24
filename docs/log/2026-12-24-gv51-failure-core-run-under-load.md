---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/count.test.ts
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/property/cedar.test.ts
  - packages/core/test/unit/log/attestations.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/core/test/unit/twin/temporal.test.ts
supersedes: none
---

**What.** The full core run failed ten tests in eight files. Four were this card's: count.test.ts and consent-counts.test.ts pin statements per call, and a read building its snapshot now runs one more (the reach's two seeks), a served read two fewer than a build. Six were load: guard-harness (300 s timeout), cedar and secrets (30 s), temporal (5,029 ms against 5,000), guard-plans on Postgres and attestations on Postgres (timeouts).

**Why.** Other agents' suites ran on the machine at the same time.

**Result.** The pins restated with the reason; each of the six passed alone straight after. After the rebase a second run failed guard-harness, cedar (two), guard-plans, secrets and this card's carry-off test on Postgres (30 s, now three minutes); all passed alone.

**Consequence.** `make perf-budget CHECK` compares query counts: its committed samples predate this card, so it will report the read's count until `MEASURE=1` refreshes them (backlogged).
