---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/src/secret-places.ts
  - docs/decisions/0062-cli-operations-through-mcp.md
supersedes: none
---

**What.** `cuts/` in the workspace's `.engram` folder is a protected place of kind output. `engram_log_rollup` and `engram_log_seal` keep `out`, but it must name a new folder inside `cuts/`; anything else is refused before a folder is made. The default stays `cuts/<time>`; a verification's `segment` reads it; the terminal's `--out` is unchanged.

**Why.** The review's recommendation, taken under the lead's words of 2026-12-23: "strive for making the whole product holistically perfect". Keeping `out` inside the folder lets an operator name a cut's folder through the MCP without reopening the leak; dropping it would lose that. Kind output, not a new kind, gives the verifier read access with no new path rule.

**Result.** ADR 0062's amendment records it and the limit: a harness without the hook, or a computed path, still reaches the folder, as it reaches the log.

**Consequence.** The answer names the path; the agent hands it to `engram_log_verify`.