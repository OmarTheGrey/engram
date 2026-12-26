---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/commands.ts
  - packages/mcp/test/admission.test.ts
supersedes: none
---

**What.** Since this card the guard statistics keep the first guard after a start whose open recorded a policy change under `after_policy_reload`, but `memory_guard_stats` still printed `after a policy reload none (read once, at start)` as fixed text, and its structured content left the count out. The CLI and AGENTS.md said there is no reach epoch until card GV4, which merged long ago.

**Why.** The card changed the server's notes and the count, not the two readers of them. Neither review ran the tool after a policy change; it was found while the card was rebased.

**Result.** The tool prints the count and carries `after_policy_reload`; the CLI and AGENTS.md say a guard after a reach epoch's move is not told apart. A new test over a listening server covers it.

**Consequence.** A test that a surface prints each count the route answers would find the next one.
