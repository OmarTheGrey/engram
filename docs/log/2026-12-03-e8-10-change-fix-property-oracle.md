---
date: 2026-12-03
author: claude-agent
type: change
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/diff.test.ts
supersedes: none
---

**What.** Review findings E8.10-2 and E8.10-3: the property's oracle no longer calls `snapshotsAt`, the code under test. It takes the events `visibleEvents` gives the viewer, cuts each point with its own running head, folds the prefix with `itemsAt` (card E1.3) and filters with `evaluateRead`; its comment says so. Histories now draw backdated clocks and moves between three scopes, two of them the viewer's.

**Why.** An oracle sharing the fold and point semantics could not catch a defect in them; the scope filter was pinned only by the inspector's test.

**Result.** The property also checks each side's seq and time and the reversal refusal, with coverage guards; 40 and 200 runs pass. It fails with every event counted, and with seq points never cut. A core unit test fails when the scope filter is removed.

**Consequence.** None beyond the tests.
