---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV70
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/hosts.ts
  - packages/core/test/unit/no-bypass-disk.test.ts
supersedes: none
---

**What.** The check of `Get-Item \\.\COM3` hung, for more than two minutes, in the check as it was before this card.

**Why.** Each word is asked of the disk. A device path that names no drive was asked too, and opening a serial port, here a Bluetooth one, may wait for what is at its other end. It did so on some runs and not on others.

**Result.** A device path with no drive and no volume in it is judged by its text and never asked, as a path on another host is.

**Consequence.** Inside the hook the watching process would have refused such a call in time; in pi, which has no clock, the session would have waited. A comparison of old and new that seemed slow was stopped twice before the cause was seen.
