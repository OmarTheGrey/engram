---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV55
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/noninterference.test.ts
  - docs/log/2026-12-26-gv55-finding-disk-held.md
supersedes: docs/log/2026-12-24-gv8-failure-load-timeouts.md
---

**What.** Card GV8's entry put three time-limit failures down to load. For one, the append on Postgres that got no answer in 35 seconds, that is wrong: the disk held it.

**Why.** Within that run Windows logged three writes by postgres.exe, each about 97 seconds long and ending in the same second (NTFS event 147), beside other programs' writes. What held the volume that time is not known: the memory cleaner logged no run that day.

**Result.** The other two, the server's cancel of ANALYZE at 30 seconds and the admission timing's test limit, are not re-examined here; both files passed alone then.

**Consequence.** Nothing in Engram was at fault, and the cause was the disk, not load. A log on a disk that stops answering refuses.
