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

**What.** A snapshot whose epoch passes becomes a shell: its member scopes' columns, head and key, and no granted row. A carry reads the granted rows again by the grant index. A rebuild, rows found written outside appendEvent (the listener now told the cause), an untrusted key, a refusal under the lock and an offboarding still drop everything.

**Why.** Keeping the stale snapshot whole would break GV4's review rule that no snapshot outlives its epoch holding a granted item's content. Stripping at staleness costs one small object per snapshot in the appending transaction, not a pass over rows, because each snapshot already keeps its columns apart. Decided under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Result.** GV4's property holds byte for byte with carries counted (110 on SQLite, 30 on Postgres at default runs).

**Consequence.** A shell holds the columns of an erased item until carried or evicted, never its content.
