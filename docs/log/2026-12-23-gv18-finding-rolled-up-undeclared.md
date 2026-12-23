---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/test/rollup-disclosure.test.ts
supersedes: none
---

**What.** The explain route's `rolled_up` field, added in the second fix pass, had no entry in GV31's declared list, and its `sha256` names a file holding other actors' reads.

**Why.** GV31's property found nothing because its kit never rolls a read up; a cut is the operator's act, outside the route table.

**Result.** Declared: `rolled_up.sha256` kept with a match constraint and an unexercised note naming the pair test that does exercise it. That test, on SQLite and embedded Postgres, with and without the option, finds the timeline identical and explain differing at that field alone. `rollup` and `file` agree between the logs.

**Consequence.** The explain route now carries an unexercised entry, so GV31's "the option closes what it removes" test no longer counts explain among the routes it requires a witness to fail; its nulled `counts` is still checked by the random pairs.
