---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/src/fs-safe.ts
  - packages/adapters/src/files/index.ts
  - packages/adapters/src/letta/index.ts
supersedes: none
---

**What.** The files and Letta stores compare under their lock and then move the file aside by an atomic rename, judging the moved bytes, instead of comparing and unlinking under the lock.

**Why.** Their co-writers (Claude Code's file tools, an editor, Letta's agent) take no lock, so a compare then unlink loses an edit made between them; after a rename, any later write is a new file nobody removes.

**Result.** What remains: a writer that opened the file before the rename and writes in place after the judge. A put-back is a hard link, so it never overwrites a newer file. A stopped process's tombstone is put back by the next instance's first locked call, never having been judged.

**Consequence.** Letta commits a removal only after the judge; a refused commit puts the file back.
