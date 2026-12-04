---
date: 2026-12-04
author: claude-agent
type: change
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/agent.ts
  - packages/cli/src/mcp-tools.ts
  - packages/cli/src/mcp.ts
  - packages/cli/test/mcp-cli-tools.test.ts
  - test/e2e/mcp.e2e.test.ts
  - docs/decisions/0062-cli-operations-through-mcp.md
supersedes: none
---

**What.** Phase B: the 18 CLI tools are the agent profile's extra tools. `packages/cli/src/tools/agent.ts` makes each an `AgentTool` bound to the launch (its Io, workspace flags, `--allow-path` folders); `mcp-tools.ts` hands them to `engram mcp`; erase, key revoke and the operator key rotation take ADR 0060's confirm tokens. ADR 0062 records the design.

**Why.** The lead's instruction of 2026-12-04: everything through the MCP, without exceptions.

**Result.** 15 tests through an MCP client (listing, budgets, tokens, delegated attestation in process and over `--server`, refusals, a leak probe), 24 handler tests, and an e2e case making a key from the claude-code fixture's launch. CLI 1342 (1 skipped), MCP 238 and server 253 (2 skipped) tests pass.

**Consequence.** `engram_install` waits for card E8.19.
