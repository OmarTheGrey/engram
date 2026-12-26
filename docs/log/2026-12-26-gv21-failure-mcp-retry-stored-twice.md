---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/kit.ts
  - packages/mcp/test/log-lost.test.ts
  - packages/cli/test/log-lost.test.ts
  - docs/decisions/0060-mcp-agent-profile.md
supersedes: none
---

**What.** The card's second review lost a `memory_write`'s commit in flight over MCP. The tool answered that the outcome was not known and to read the log first, and then `next: ... retry once`. Agents are told to follow that line. The second call stored the memory again under a new id.

**Why.** The line was chosen by the outcome `failure`, which every 503 took. Each call mints its own id, so nothing joins the two. The first review mended the message alone, and no test read the two together.

**Result.** The line follows the error's code: look first (`memory_events` with the item's id), then make only what is missing; a tool that only reads is asked once more. A CLI-supplied tool (an import, an erasure) answers the same. The tests follow the line as an agent would: one item stored.

**Consequence.** ADR 0060 amended; the skill says it.
