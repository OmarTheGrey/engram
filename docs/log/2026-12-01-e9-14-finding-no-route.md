---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.14
chapter: discussion
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** Offboarding has no HTTP route, so MCP, the pi extension and the inspector cannot erase or issue a receipt; only the CLI on the log's machine can.

**Why.** The card builds the CLI only.

**Result.** `engram erase --server` is refused as usage; served surfaces would need a route, `make api`, and an authenticated operator, and the receipt's key would have to be the server's.

**Consequence.** A backlog row.
