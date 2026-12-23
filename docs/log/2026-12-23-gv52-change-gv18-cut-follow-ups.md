---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/test/tools.test.ts
  - packages/core/src/plane/bypass.ts
  - packages/core/src/export/otel.ts
  - packages/core/test/unit/plane/bypass.test.ts
  - docs/decisions/0062-cli-operations-through-mcp.md
supersedes: none
---

**What.** Four of card GV18's sixth-review points, after its merge (#355). `engram_log_rollup` and `engram_log_seal` refuse a cuts folder that is a link or junction, or whose canonical path is not the folder's own, writing nothing where it points; a refused cut takes back the folders the call made, each only while empty; a hook's denial for one of Engram's own files says so (core's `ENGRAM_FILES_CLAUSE`, kept by the OpenTelemetry export's templates) instead of "inside the root of store engram"; ADR 0062's amendment no longer says a glob reaches the folder.

**Why.** Each was shown red first: the junction let a rollup through, a refused seal left `cuts/<time>`, the reason named a store.

**Result.** Pilot-run code edited: packages/core/src/plane/bypass.ts (a bypass reason only). Registered bytes: no registered result holds a bypass reason.

**Consequence.** GV18's points (2) and (6) stay in its pool.
