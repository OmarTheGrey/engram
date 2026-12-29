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
supersedes: none
---

**What.** On NTFS a program can switch time updates off for one open file and then write to it. Neither the modification time nor the change time moves.

**Why.** The system offers this for backup programs. Like putting the times back, it needs one call that ordinary editors do not make.

**Result.** Reproduced on this machine: the words changed, both times stood. The same write through an ordinary handle moved both. It joins the two edits already in ADR 0077's table.

**Consequence.** A large store on a server shows such an edit within ten minutes, and commands within a day. A store of up to 1,000 files, and a full check, miss none of the three.
