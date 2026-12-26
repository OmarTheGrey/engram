---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV21
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/core/src/db/postgres.ts
  - packages/server/src/contract.ts
  - packages/core/test/db/reconnect.test.ts
supersedes: none
---

**What.** A lost connection fails the call with `DbConnectionLostError`, refuses every later statement of its transaction, and the next call connects again, with backoff for up to 5 seconds, which the client's wait allows for, so a longer outage fails calls and never closes the handle; a guard answers an empty context with a new rule, `engram/guard/connection-lost`, `decision_id` null and `cut.stage` lock, as a missed deadline does. A handle whose session a bare `SET` changed closes as before.

**Why.** The card asks that the statement in flight fail closed with its reason and the next call proceed. The deadline's rule would misname the cause.

**Result.** A backend terminated in the middle of a guard: the empty context, no event, nothing committed; the next guard answers the same items. A connection lost during the commit is in doubt (gv21-decision-log-unavailable).

**Consequence.** `POST /guard`'s `cut.rule` gains one value (OpenAPI regenerated).
