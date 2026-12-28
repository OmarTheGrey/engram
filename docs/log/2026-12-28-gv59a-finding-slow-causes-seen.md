---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/hook-guard.ts
  - packages/cli/src/registry.ts
  - packages/core/src/plane/approvals.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** Likely causes of lost time, read in the code while the list was made, and not measured.

**Why.** Parts c and d start from a profile; these say where to look first.

**Result.** The hook is two Node processes a call, three when it blocks. The one that decides loads all of `@engram/mcp`, core and the server to judge a command. Every command loads the registry, which loads core and the ingest readers for a few constants, and builds the whole help text whether or not it prints it. The approval queue, findings, conflicts, asks and held answers each parse every event of the log for one page, and the scope list every item. `POST /read` lists the whole store folder first, changed or not.

**Consequence.** Each is a suspicion until part b's profile shows its share.
