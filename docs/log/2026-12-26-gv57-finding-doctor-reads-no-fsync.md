---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV57
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/durability.ts
  - packages/cli/src/doctor.ts
supersedes: none
---

**What.** `engram doctor` can say that a commit survives a power loss when it does not.

**Why.** Found by reading, while checking which tests depend on `fsync`. `durabilityReport` reads `synchronous_commit` alone on Postgres. On a server run with `fsync=off` a commit is not forced to the disk whatever `synchronous_commit` says.

**Result.** Not fixed here, since this card changes tests only, and not run: no test covers it. A managed server does not offer the setting, as a rule; a server someone tuned for speed may have it.

**Consequence.** Card GV58 reads `fsync` beside it, and says that a commit may not survive a power loss when it is off. `full_page_writes=off` is worth the same look.
