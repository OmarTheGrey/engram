---
date: 2026-12-01
author: claude-agent
type: change
card: RD2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read-reason.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/visible.ts
  - packages/server/src/routes.ts
  - packages/view/src/view.ts
  - packages/core/test/property/read-reason.test.ts
supersedes: docs/log/2026-11-28-e8-16-finding-read-reason-counts.md
---

**What.** A reader is shown its read event without the count of the projected items outside its reach: in the event `Plane.read` and `Plane.readById` return, in its timeline and in the explain route's counts; the log keeps the count.

**Why.** The count told a non-member how many items the log holds (11 on the canary workspace, 0 on an empty one).

**Result.** `shownReadReason` replaces the clause with `items outside the reader's reach are not counted for the reader`; `parseReadReason` reads both forms and `ReadCounts.out_of_reach` is optional. A property test (1,000 runs) holds the shown form to the stored one but that clause. The inspector and the TUI print the withheld line.

**Consequence.** Tests that read the count off the returned event now read the log's record.
