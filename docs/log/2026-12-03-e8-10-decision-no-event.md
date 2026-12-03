---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/diff.ts
  - packages/server/test/diff.test.ts
supersedes: none
---

**What.** A diff appends no event.

**Why.** It decides nothing and changes nothing, and shows nothing the timeline does not show the viewer, as `POST /events`, who-can-read and explain-absent append none. Recording it as a read event would put in `item_ids` items the read filter does not admit now, which the invariants' oracle would judge a leak.

**Result.** The unit, route and Playwright tests check the log's length is unchanged after a diff.

**Consequence.** No audit record of who compared what; the timeline it derives from is the record.
