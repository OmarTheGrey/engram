---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/leakage.test.ts
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** Windows records an exclusive NTFS resource held for over 30 seconds as event 157 (Microsoft-Windows-Ntfs/Operational). I compared those events with this card's time limits.

**Why.** A stalled disk would explain a 30-second limit better than processor load.

**Result.** The whole server run of 02:18 to 02:39 on the 26th, in which `leakage.test.ts` took 32.1 seconds for one test against its limit of 30, has no such event, so its cause is not the disk by this evidence; the file passes alone, 20 of 20 in 37 seconds. The invariants run of 15:57 to 16:20 on the 25th, in which a Postgres insert had no answer within 35 seconds, contains one, at 16:09:39: consistent with a stall, not proof of one.

**Consequence.** Event 157 is worth reading beside any time limit before it is put down to load.
