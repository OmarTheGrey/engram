---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV34
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/transports.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** A live session of `engram mcp --http` keeps the body of every call until it ends: about 205 KB for each call of 200 KB, whatever the tool and with nothing recorded for `memory_simulate`.

**Why.** The MCP SDK's transport, answering in JSON, resolves a call and leaves its entry in a private map; its streaming mode removes it. The SDK's own server alone, with nothing of Engram, kept the same 205 KB, with 221 entries after 221 calls. A plain Hono app kept 0.6 KB.

**Result.** Older than this card; not changed here. Bodies are limited to 1 MB, and a session ends after 30 idle minutes or when 64 newer ones push it out, so what is held is bounded by how long an agent works, not by the server.

**Consequence.** Card GV54, item 18. These figures are a scratch measurement on one machine, not a result.
