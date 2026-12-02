---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/core/src/log/sqlite-bytes.ts
supersedes: none
---

**What.** Settled: `engram erase --reclaim` (SQLite only, off by default) runs `secure_delete`, VACUUM and a truncating checkpoint after the offboarding.

**Why.** Without a way to reclaim, the CLI could never issue a receipt that verifies valid under redaction.

**Result.** It changes no row and no chain entry; it says when another connection kept the WAL from truncating. It is opt-in: VACUUM rewrites the whole file and waits for other connections.

**Consequence.** A later card may make it the default under shred and redaction alike.
