---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/db/backends.ts
  - packages/core/test/property/timing-parity.test.ts
  - packages/core/test/property/deadline.test.ts
supersedes: none
---

**What.** Most guard tests on Postgres did not run the way a served guard now does.

**Why.** Tests share connections, and each was reset by `DISCARD ALL` between two tests. That drops the names, so the handle's next guard was undone, asked again unnamed, and it named nothing for every test after it. Timing parity sent no read ahead at all.

**Result.** The reset now leaves the kept statements, as a served session does, and timing parity sends its reads ahead. It and the deadline property fail if one handle of theirs gives up its names or if no read ran by a kept plan. Both passed so, with nothing else changed.

**Consequence.** The fallback worked unseen for hundreds of tests. A fallback that never fails has to be counted.
