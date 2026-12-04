---
date: 2026-12-04
author: claude-agent
type: change
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/install.ts
  - packages/cli/test/mcp-cli-tools.test.ts
  - docs/decisions/0062-cli-operations-through-mcp.md
supersedes: none
---

**What.** `engram_install`: card E8.19's installer as an MCP tool, after the rebase onto main with E8.19 (#236). It builds `engram mcp install`'s own arguments and runs `requestOf` and `installEngram`, the command's functions.

**Why.** The last CLI operation without a tool; the lead's instruction leaves nothing to a person, installing included.

**Result.** Four tests through the MCP client: print writes nothing and its entry is the session's launch; a write is two calls whose plan lists every file, each written; eight arguments naming another actor, authority, profile, log, server or project are refused; under `--authority model` the entry keeps model authority and writing is refused. Two mutants (memberships dropped, no plan) each fail.

**Consequence.** Nineteen CLI tools in all.
