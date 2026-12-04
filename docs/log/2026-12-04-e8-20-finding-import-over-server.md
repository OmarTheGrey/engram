---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.20
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/server/src/auth.ts
supersedes: none
---

**What.** Over a server with credentials an import's rows are written by `import:<principal>`, which the server refuses unless the request's credential is that actor's (ADR 0042 binds the actor to the credential).

**Why.** `engram import --server` has the same limit today; the import actor is what keeps an importer from approving their own rows (ADR 0026).

**Result.** `engram_key_create` with `for: import` and `source: import` makes that key.

**Consequence.** Phase B or card E8.19's installer gives the import tool that credential when the session is served.
