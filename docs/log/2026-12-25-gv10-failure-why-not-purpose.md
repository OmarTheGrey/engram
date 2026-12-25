---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/server/src/routes.ts
  - packages/mcp/test/purpose.test.ts
  - packages/mcp/skill/engram/references/loops.md
supersedes: none
---

**What.** The review's probe P4: memory_why_not sent `purpose` to POST /explain-absent, whose strict request had no such field, so every call naming a purpose was refused 400 though the skill told agents to pass one; the route never forwarded a purpose to core either. No MCP test passed a purpose to any of the four tools, and the CLI's purpose was tested only on its refusal; the card's offline demonstration was not built.

**Why.** The request field was added to read, read by id and guard but not to explain-absent, and only refusals were tested.

**Result.** The field and its forwarding added (`make api`); MCP tests on memory_read, memory_get, memory_why_not and memory_guard under a clearance policy, each a success and an unlisted purpose; two skill examples; a CLI test of the demonstration through `engram guard` and `engram read`.

**Consequence.** A request field is tested succeeding on every surface.
