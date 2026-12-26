---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV55
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/embedded-postgres.ts
  - packages/core/test/db/transport-child.ts
  - packages/core/test/db/transport.test.ts
supersedes: none
---

**What.** An embedded test server stops answering once its log pipe is full.

**Why.** Its log goes to a pipe that only the starting process's event loop reads. A synchronous run never lets the loop turn. The server writes an error to its log before it sends it, so a full pipe stops both, and no statement limit ends it. It was met while the review's measurement was run again: a statement got no answer in 35 seconds with no hold of the disk.

**Result.** 263 failed statements filled it, each time; with a parent that reads, 3,000 did not. The test helper's server now logs no statement's error (`log_min_messages=log`; FATAL stays), and a test fails 1,000 in a row. A real server logs to a file and is not concerned.

**Consequence.** The residue check starts its own server without the flag; its runs log no error.
