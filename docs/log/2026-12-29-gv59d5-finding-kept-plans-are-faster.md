---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/db/kept-plans.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - docs/decisions/0024-db-backends-synchronous-contract.md
supersedes: none
---

**What.** A generic plan, made without its parameters, is never the worse one for a guard's reads.

**Why.** Postgres may turn to it after five calls, and it could suit only some askers.

**Result.** In process, 50 calls each, twice: one and 200 partitions, little and much reach, questions of a common word, a rare one and eight, with 100 granted items an asker. At 10,000 items the median guard was 4.3 to 12.0 ms faster by kept plans in all 24 runs. At 100,000 it was up to 10.6 faster in 23, and level in one, 310.9 against 310.2. Answers were the same throughout. A session that planned on an empty log fared the same once it was full. The PC was in use and the script is not committed.

**Consequence.** No setting steers the choice. A test holds that the generic plan of every statement seeks an index.
