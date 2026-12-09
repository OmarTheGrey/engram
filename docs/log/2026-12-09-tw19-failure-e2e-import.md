---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - test/e2e/voice.e2e.test.ts
  - packages/mcp/test/stdio-session.ts
supersedes: none
---

**What.** The end-to-end demonstration first imported `@modelcontextprotocol/sdk` from the repository root, where it is not a dependency, and did not load.

**Why.** Only `packages/mcp` depends on the SDK.

**Result.** The test uses `packages/mcp/test/stdio-session.ts`, as the other layer 6 MCP tests do.

**Consequence.** None.
