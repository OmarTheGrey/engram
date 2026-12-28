---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV67
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/cli/src/doctor.ts
supersedes: none
---

**What.** Two limits of the index as the default.

**Why.** The review asked what a second process meets during a first build, and what a gap in the middle of the index does.

**Result.** A second process waits for the log's lock and then fails: after about 5 seconds on SQLite ("database is locked"), 30 on Postgres. A first build of 100,000 items on Postgres takes about half of that, so a larger one passes it. The open looks at the first and last items only, so a gap between them stays, and a guard leaves those items out without saying so.

**Consequence.** `engram doctor` reports the gap and now names `engram log rebuild`, which repairs it. An operator upgrades a large log with one process.
