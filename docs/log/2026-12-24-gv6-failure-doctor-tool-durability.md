---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/src/mcp.ts
  - packages/cli/src/tools/context.ts
  - packages/cli/test/tools.test.ts
  - packages/cli/test/guard-batch.test.ts
supersedes: none
---

**What.** The independent review found that `engram_doctor` misstated the session's durability. Under `engram mcp --durability normal` the session's log commits under SQLite synchronous NORMAL, yet the tool ran `doctor --json --db <log> --root <root>` with no `--durability`, so its check answered ok, "full (synchronous=FULL, ...): survives ... a power loss". The reviewer's probe: openDb with normal gave power_loss false; the tool's argv gave ok, full.

**Why.** mcp.ts parsed the mode but never gave it to the tools, and the test checked only a default launch.

**Result.** Two failing tests first (the tools test with the launch's mode; an end-to-end `engram mcp --http --durability normal` session): both answered ok. Fixed: `LaunchFlags.durability`, set by mcp.ts, passed by the tool; over --server the check is a skip saying the mode is the server's to state. Both pass.

**Consequence.** A durability claim through MCP is now the session's own.
