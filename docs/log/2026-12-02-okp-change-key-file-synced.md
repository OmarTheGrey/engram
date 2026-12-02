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
supersedes: docs/log/2026-12-01-okp-decision-new-key-by-rotate.md
---

**What.** Review finding OKP-2: `createOperatorKeyFile` writes through a file descriptor, syncs it, and on POSIX syncs its folder's entry, before it returns; a failed write or sync removes the file.

**Why.** A rotation commits under the new key right after; without the sync a crash could leave the log under a key on no disk.

**Result.** A test with an injected sync sees the bytes written before the first sync (one sync on Windows, two on POSIX) and no file after a failing one; removing the sync or the cleanup each fails it.

**Consequence.** The rotate decision's claim holds now.
