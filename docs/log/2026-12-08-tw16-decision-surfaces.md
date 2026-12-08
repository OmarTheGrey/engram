---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/registry.ts
  - packages/ui/src/Queue.tsx
  - packages/cli/src/tui/screens/review.ts
supersedes: none
---

**What.** `POST /twin/ask-person` (content, 403 under the loopback waiver), `POST /twin/asks` (content), `POST /approvals/answer` (authority); the MCP tool `twin_ask_person` (twin toolset, with `list`), and `memory_approve` with `note` or `grant` for the answer; `engram twin ask-person`, `engram twin asks`, `engram review answer`; the TUI's profile buttons and the queue's Answer; the inspector's Queue showing questions in their own table.

**Why.** The card names the asker's tool, the existing approval tools for the owner, the CLI and the Queue; the brief asks for the fuller set where a surface makes the feature visible. A decline stays `/approvals/refuse`.

**Result.** Twin toolset descriptions at 2,397 of 2,400 characters; no budget raised.

**Consequence.** Card TW43 builds the colleague's screen over the same routes.
