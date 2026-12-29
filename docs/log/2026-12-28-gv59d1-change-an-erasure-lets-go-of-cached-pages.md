---
date: 2026-12-28
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/held-pages.ts
  - packages/core/src/db/sqlite.ts
  - packages/core/test/unit/db/held-pages.test.ts
supersedes: none
---

**What.** An offboarding now has every SQLite connection of its process let go of the pages it had read.

**Why.** This card lets a connection hold 64 MiB of pages instead of 2. A connection drops them when it next begins a transaction after another's commit. Until then an idle one kept an erased person's pages in memory, and the comment beside the setting said otherwise.

**Result.** Connections register when they open and release their memory when the offboarding ends, whatever it decided. The test holds that each connection, the one batches read on included, is told so once the erasure has committed. SQLite does not overwrite the memory it frees. The comment is corrected.

**Consequence.** A connection of another process keeps its pages until it is next used or closed. That was so with 2 MiB; a server is used often, so it is short.
