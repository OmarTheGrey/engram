---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV51
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/core/src/plane/principal.ts
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: none
---

**What.** `onReachMove` kept one listener per handle in a WeakMap, so a second registration replaced the first without a word. The test registered one beside the principal snapshot's own: after a reach-changing write the snapshot was still held (cached 1, rows 1), the stale reach card GV4's review closed.

**Why.** Card GV4's final review, point 4. No product code registers a second listener today, but card GV10 plans to key clearance beside reach on the same event.

**Result.** The map now holds a set; every listener runs in the order registered. The test passes on SQLite and embedded Postgres, with the untrusted-key test of point 3 beside it.

**Consequence.** A later listener needs no care for the snapshot's.
