---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV1
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/server/src/export.ts
  - packages/core/src/export/otel.ts
  - packages/server/test/guard-route.test.ts
supersedes: none
---

**What.** The guard's stage timings are not part of what an asker receives. Core's `GuardResult` keeps them (card GV2 calls the plane in process); the decision export puts them on the read event's span (`engram.guard.<stage>_ms`); `engram guard --timings` prints them in process only. `POST /guard`, `memory_guard` and `engram guard` over a server carry none.

**Why.** The reviewer measured 3,000 hidden items moving the median resolve from 0.14 to 7.2 ms and fetch from 0.33 to 11.7 ms: both stages scan the whole log, so the timings told an asker how much it may not read. The coordinator's decision of 2026-12-13.

**Result.** A test holds the served answer to no timing field, and two logs that differ only outside the asker's reach to the same whole answer.

**Consequence.** Card GV8's parity is what would let timings return to the asker; cards GV2, GV8, GV23 and GV31 carry a dated line.
