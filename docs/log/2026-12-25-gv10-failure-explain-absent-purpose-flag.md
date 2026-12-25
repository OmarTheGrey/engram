---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/src/commands.ts
  - packages/cli/test/guard.test.ts
  - packages/cli/test/commands.test.ts
supersedes: none
---

**What.** `engram explain --absent` had no `--purpose` flag, while the route and the MCP tool memory_why_not took one after the first fix pass, so the CLI and MCP surfaces differed.

**Why.** The fix pass added the field to the contract and the MCP tests, and not to the CLI's registry entry.

**Result.** The card's CLI demonstration gained three calls first (it failed: unknown option): for payroll the pay note is answered for, exit 0; without a purpose it is refused as an unknown id, exit 1; an unlisted purpose is refused, exit 1. The flag is now in the registry (with --absent only, a usage error otherwise) and sent as the route's `purpose`; the help golden and AGENTS.md's line carry it. The test passes.

**Consequence.** Every surface of explain-absent takes the purpose.
