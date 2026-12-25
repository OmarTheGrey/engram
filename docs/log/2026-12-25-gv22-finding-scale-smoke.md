---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/scale/log-1m.test.ts
  - packages/core/src/log/segment.ts
  - packages/core/src/log/rollup.ts
supersedes: none
---

**What.** The million-event test at its smoke size, 20,000 events (1,000 items, 19,000 reads, cap 3), on this loaded machine: a thousand events appended in 460 ms over the first tenth and 416 over the last (ratio 0.90); the rollup moved 19,000 reads and 50,384 explanation rows into 0.53 MB of zstd from 38 MB of JSON in 12.5 s; the seal held 20,000 entries, 1.3 MB from 13.6 MB, in 12.6 s; verify 3.1 s (UNSIGNED, no checkpoint kept outside); open from the snapshot replayed 0 events in 190 ms against 20,000 in 1,847 ms; snapshot 1.05 million characters; 47.7 MB on disk.

**Why.** Engineering figures, not a result.

**Result.** Cuts cost about 0.6 ms an event, so about ten minutes each at a million if linear. `sealSegment` holds every body of its range in memory at once, and the snapshot grows with items, about a thousand characters an item, so 50,000 items stay under the cap.

**Consequence.** Backlog: the million-event run; a streamed seal if it does not fit.
