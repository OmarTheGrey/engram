---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/audience.ts
  - packages/core/src/items.ts
  - packages/core/test/unit/plane/audience-work.test.ts
  - docs/architecture.md
supersedes: none
---

**What.** The second review: architecture.md, guard.ts and the counted-work test said a guard over one candidate reads as many rows whatever the reach holds. With items shared with a member it does not: 2,000 of them, 2,006 rows for one member, every body parsed under the log's lock. And each such item walked every member again: with a thousand, the members-times-items product the first review had blocked.

**Why.** The test's reach held exactly one granted item at every size, so it could not see either growth, and the sentence was written from it.

**Result.** An arm whose shared items grow, by an exact grant, a pattern and grants no two items share, failed first (61,000 members judged against 6,000). Judged members no longer grow; over candidates no body is parsed.

**Consequence.** What does grow is stated (gv34-finding-shared-items-work).
