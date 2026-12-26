---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/guard-route.test.ts
  - packages/server/test/leakage.test.ts
  - packages/server/test/noninterference.test.ts
  - packages/server/test/operator-key.test.ts
supersedes: none
---

**What.** The first whole server run failed five tests. One was a stale expectation: guard-route.test.ts still asked that an audience be refused naming card GV34; it now expects the one refusal of an audience that does not resolve. Four were load: the leak suite's alike test and the operator key's Letta test timed out at 30 seconds, and the noninterference suite's two Postgres cases lost their embedded server (ECONNRESET, then ECONNREFUSED).

**Why.** The stale test was missed because the interrupted attempt changed the route and ran only its new tests. Up to nine other agents ran suites on the machine.

**Result.** Alone, the three files and audience.test.ts pass (61 passed, 2 skipped, 31 seconds), and noninterference passes (50 passed) in 25 minutes beside other agents' suites.

**Consequence.** None for the card.
