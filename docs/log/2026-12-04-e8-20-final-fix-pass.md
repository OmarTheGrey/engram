---
date: 2026-12-04
author: claude-agent
type: change
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/context.ts
  - packages/cli/src/tools/workspace.ts
  - packages/cli/src/tools/local.ts
  - packages/cli/src/tools/install.ts
  - packages/cli/src/tui/snippets.ts
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/tools.test.ts
  - packages/cli/test/mcp-cli-tools.test.ts
supersedes: none
---

**What.** The verification's last items: (b) `--allow-path` is a path flag of the installer, absolute against the session's project; (c) the whole-log report and the checkpoint check every argument before claiming their file, and release it on any failure; (d) a claimed output is written through the handle that created it; (e) icacls by its full path under the system root, the user from the OS; (f) the install plan names each backup and says remove for a skill file taken out.

**Why.** N1 to N5 of the verification of card E8.20's fix pass.

**Result.** A test each, and a mutant each that fails it (six). The CLI tool tests: 37 handler, 21 through the MCP client.

**Consequence.** The wording of (a) is its own entry.
