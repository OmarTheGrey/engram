---
date: 2026-12-02
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/operator-key.ts
  - packages/server/test/operator-key.test.ts
supersedes: none
---

**What.** Review finding OKP-4: the place check judges where a key path really leads: the longest existing part through `realpathSync.native` (links, junctions, short names), and the log's folder compared without case on Windows and macOS.

**Why.** A key reached through a link into the log's folder or a repository passed the check, and macOS's case-insensitive volume was compared with case.

**Result.** Tests: a junction (Windows) or symbolic link (elsewhere) into the log's folder and into a repository refused for create and load; a link to a file there refused on POSIX; case folded for darwin and win32, kept for linux. Dropping the realpath or the darwin fold each fails one.

**Consequence.** Nothing.
