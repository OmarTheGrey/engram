---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/audience.ts
  - packages/core/src/items.ts
  - packages/core/src/plane/guard.ts
  - packages/server/src/auth.ts
  - packages/cli/src/tui/snippets.ts
  - packages/cli/src/commands.ts
  - docs/tasks/GV26.md
supersedes: none
---

**What.** The second review's three blocking findings closed, each by a test that failed first: the limit counted credentials (gv34-failure-limit-counted-credentials), an installed key file was relative (gv34-failure-installed-key-file-relative), members were walked for every shared item (gv34-failure-members-walked-per-shared-item). Its two small points too: ids resolved one by one, and an empty name answered as none. The two limits it accepted stay stated.

**Why.** The review of 2026-12-26.

**Result.** Pilot-run code edited: `packages/core/src/items.ts`, in functions only an audience reaches. Registered bytes: none can move, since no registered run names an audience; the 19 runner fixtures and the GateMem bench are replayed again.

**Consequence.** No migration, schema version, policy option or generated file changes.
