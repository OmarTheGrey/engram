---
date: 2026-12-03
author: claude-agent
type: change
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/core/src/diff.ts
  - packages/server/src/routes.ts
  - packages/core/test/unit/diff.test.ts
supersedes: none
---

**What.** Verification finding V-1: a write that moves an item out of a scope records `scope_from: null`, so the scope's members never saw it, and the diff, cutting by their events only, folded it into an earlier time point and missed the removal. `visibleEvents` now shows the move to members of the scope it left (`moveSources`, the previous version's scope), and the diff counts by the same rule (`visibleInLogOrder`).

**Why.** Decided by the orchestrating session under the lead's instruction of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"): fix the timeline itself.

**Result.** The review's frank example is a test: the default diff removes the item, cause `moved`. Two sides reporting one seq hold the same items. Each fails without the fix.

**Consequence.** `POST /events` derives moves from the whole log and cuts its page after.
