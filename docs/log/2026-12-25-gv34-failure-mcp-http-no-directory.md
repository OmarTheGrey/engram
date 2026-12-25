---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp.ts
  - packages/server/src/workspace.ts
  - packages/cli/test/mcp-audience.test.ts
supersedes: none
---

**What.** Over `engram mcp --http --keys`, every audience was refused, ids the key file holds included, and `--audience-keys` is refused there, so the operator had no way round it. The help, a comment and AGENTS.md said the credentials resolve it.

**Why.** The credentials went to the transport that authenticates sessions; the in-process app behind it was built with neither credentials nor a directory. The tests covered `engram serve` and a directory handed to the workspace, never this transport.

**Result.** mcp-audience.test.ts failed first, over the real transport. The app is given the directory of the transport's own credentials, the key file read live: a held id narrows, an unknown one is refused, a key revoked in mid session stops resolving, and an issuer's subjects file resolves too.

**Consequence.** `--audience-keys` is also refused with `--tools c7`, at `mcp install` too.
