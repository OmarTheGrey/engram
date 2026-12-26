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

**What.** Card GV8's entry put three time-limit failures down to load. One, the append on Postgres that got no answer in 35 seconds, was very likely the disk, not load.

**Why.** Within that run Windows logged three writes by postgres.exe, each about 97 seconds long, ending in the same second (NTFS event 147), beside other programs' writes. 97 seconds before that second the system deleted the volume's oldest shadow copy (Volsnap event 33), which may be what held it. The memory cleaner of card GV46's stalls logged no run that day.

**Result.** The log does not say which server those writes were, so this is not proved. The other two failures are not examined again here; both files passed alone then.

**Consequence.** Nothing points at Engram. A log on a disk that stops answering refuses.
