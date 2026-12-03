---
date: 2026-12-03
author: claude-agent
type: change
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/replay.ts
  - packages/core/src/diff.ts
  - packages/core/test/unit/diff.test.ts
supersedes: none
---

**What.** Review finding E8.10-1 (blocker): `snapshotsAt` now takes the events that count, and `scopeDiff` passes those the viewer may see (`eventVisibleTo`); only they move a side's seq and clock or cut a time point, while the fold still applies every event.

**Why.** A side's `seq` and `at` were read from every event of the log, so a member learned the exact time of another scope's events, which no timeline shows it.

**Result.** Three tests on the review's reproduction (eve writes her own scope between two of dana's team:core writes): a seq naming eve's event reports dana's seq 0 and its time; a time point stepped second by second across eve's event answers alike; every reported seq and time is a timeline event's, the point's own, or now. Each fails with every event counted.

**Consequence.** The diff fixture's first side now names dana's seq 6, not eve's seq 7.
