---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/src/events.ts
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: none
---

**What.** A snapshot whose epoch passes becomes a shell: its member scopes' columns, head and key, and no granted row. A carry reads granted rows again. A rebuild, rows written outside appendEvent (the listener now told the cause), an untrusted key, a refusal under the lock and an offboarding still drop everything.

**Why.** Keeping it whole would break GV4's review rule that no snapshot outlives its epoch holding a granted item's content. Each snapshot keeps its columns apart, so staling costs one small object, not a pass over rows. Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Result.** GV4's property holds byte for byte with carries counted (110 on SQLite, 30 on Postgres at default runs).

**Consequence.** A shell holds the columns of an erased item until carried or evicted, never its content.
