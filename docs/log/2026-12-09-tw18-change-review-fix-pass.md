---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/core/src/plane/hold.ts
  - packages/core/src/plane/twin-answer.ts
  - packages/core/test/unit/plane/answer-hold.test.ts
  - packages/core/test/unit/plane/offboard-side-tables.test.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** The review's five findings closed, tests first. 1: an agent's release is labelled "released by the agent under delegated authority; not reviewed", its stamp `owner_reviewed: false`, `review_by: "agent"` (tag, core, renderers, the view's stamp line). 2: every refusal a delivery gives, decline or expiry, has one shape, timed at the hold, `delivery_id` null; row R16 says so. 3: an ask whose answer is held or declined leaves `twinUnansweredAsks`; `twinAsksAwaitingReview` and the route's `awaiting_review` list it as awaiting review on MCP, the CLI, the terminal and pi (no inspector page lists unanswered asks). 4: the side-table test seeds two real marks on SQLite and Postgres and expects 2 erased. 5: `twin_held`'s unknown-id `next:` line worded as the unknown answer.

**Why.** The review of card TW18.

**Result.** Rebased onto card TW19 (migration 12; this card keeps 13).

**Consequence.** Card TW62 folds the hold acts in after it merges.
