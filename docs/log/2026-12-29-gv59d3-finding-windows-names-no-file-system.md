---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0077-a-store-is-asked-what-changed-before-a-read.md
  - packages/adapters/src/stamps.ts
  - packages/adapters/test/survey.test.ts
supersedes: none
---

**What.** A program without a native module cannot ask Windows which file system a folder lies on: Node's statfs answers type 0.

**Why.** FAT and exFAT keep no change time, and what times they keep go by steps of 10 milliseconds to 2 seconds. Their stamps must not be believed.

**Result.** The time itself tells. None of 20,035 files on NTFS here had a change time on a whole 10 milliseconds. A file whose change time is on one, or missing, is now read every time.

**Consequence.** This is reasoned and tested with made-up times only: no FAT or exFAT volume was at hand. A file that falls on such a step by chance costs one more read.
