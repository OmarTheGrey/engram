---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/cli/src/registry.ts
  - packages/cli/src/doctor.ts
  - packages/mcp/src/agent/tools.ts
  - packages/server/test/noninterference-kit.ts
supersedes: none
---

**What.** `--retrieval index` is taken by engram guard (in process), serve and mcp, and carried by mcp install; it is refused with `--server` (the server's plane is built with its own), beside `--tools c7` (a registered condition), and for any other value. Doctor's `text index` check warns, never fails, when the index disagrees with the projection. memory_guard's structured items gain `matched`, the question's words each holds, only when the server uses the index. GV31's kit serves a new `index` setup.

**Why.** Plan rule 8: the capability reaches the agent through MCP, and a model told which words matched can rephrase. A warning suffices for doctor because a rebuild fills the index from the events.

**Result.** CLI, MCP and skill example tests pass; the noninterference selector maps `retrieval` to the index setup.

**Consequence.** Without the flag every surface's bytes are as before.
