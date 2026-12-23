---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/src/secret-places.ts
  - packages/cli/src/hook.ts
  - packages/core/src/log/rollup.ts
  - docs/decisions/0062-cli-operations-through-mcp.md
supersedes: none
---

**What.** The sixth review said merge and left six points for a later card. (1) A junction or symlink at `<.engram>/cuts` redirects a cut's write, since `cutFolderArg` follows it; refuse when the canonical path of `cuts` differs from its resolved path. (2) A hook entry without `--db` guards only `<home>/.engram/cuts`, not a project log's (older than GV18; the log, exports and audit share it). (3) ADR 0062's amendment and the decision entry say a glob can reach the folder; only computed paths can. (4) A refused cut leaves an empty `cuts/<time>` folder. (5) The hook's denial for a cuts path says "inside the root of store engram". (6) A rolled-up guard read loses its guard clause from the live reason.

**Why.** Each is a hardening or wording.

**Result.** Not fixed here.

**Consequence.** For (6), a card reading the guard mark from old reads needs `namesMore` to keep them live.
