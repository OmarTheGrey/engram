---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/snapshot.ts
  - packages/core/test/unit/log/snapshot.test.ts
supersedes: none
---

**What.** A cut saves no snapshot when its JSON would exceed `SNAPSHOT_MAX_CHARS`, 2^27 characters, a quarter of V8's longest string; the length is summed a row at a time, so no whole string is built to measure it. The cut still succeeds and says why; the log then opens and rebuilds by a full replay, as before card GV19.

**Why.** The payload is written, digested and read as one string, so above about 512 MiB of bodies the cut would throw and rollups and seals would start failing on logs GV18 cut fine, against F11. Streaming it needs a new digest and format, best paired with card GV22's scale run.

**Result.** The lead's instruction of 2026-12-03: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Consequence.** Backlog: a streamed snapshot format, and measuring the cap at scale.
