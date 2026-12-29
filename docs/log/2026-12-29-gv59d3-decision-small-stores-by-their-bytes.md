---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0077-a-store-is-asked-what-changed-before-a-read.md
  - packages/adapters/src/stamps.ts
supersedes: none
---

**What.** Up to 1,000 files, a store is told unchanged by a digest of every file's bytes, read before every read. Beyond, by what the system says of each file: its size, times, file id, volume, mode and links.

**Why.** Bytes miss nothing. The orchestrating session set the line at 0.3 seconds, and asked that both be timed first.

**Result.** Sixteen files read at once took 0.17 to 0.24 seconds for 1,000 files, 0.42 for 1,500 and 1.9 for 10,000, on a machine with other work. Asking the system about 10,000 took 0.19.

**Consequence.** A stamp of the second kind can miss an edit, so a server reads every file again within ten minutes and each command a share. Only the product's opener asks for either kind.
