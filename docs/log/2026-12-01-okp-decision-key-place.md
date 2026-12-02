---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/operator-key.ts
supersedes: none
---

**What.** A key file is refused in the SQLite log's folder or below it, inside any folder with `.git` above it, and on POSIX when group or others may read it.

**Why.** A backup of the log's folder would carry the key beside the wrapped copies a rotation strands; a repository may be committed; ssh refuses a readable private key for the same reason.

**Result.** A Postgres log has no folder to check; Windows modes are not checked.

**Consequence.** An operator whose home is a repository must keep the key outside it.
