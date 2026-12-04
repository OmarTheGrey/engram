---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0062-cli-operations-through-mcp.md
  - packages/cli/src/hook.ts
  - packages/mcp/README.md
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Card E8.20's texts said nothing protects the keys from the agent's shell until HOOK2 lands; they now say what the shell check covers and what stays out of reach.

**Why.** E8.20 merged as #237 with those sentences; HOOK2 is the card they waited on.

**Result.** ADR 0062 decision 8, the CLI hook's comment, the MCP README's limits line and the backlog row of finding E8.20-5 (now fixed by HOOK2) state the covered cases, that a script run by name or a path built at run time stays out of reach, and the threat model. AGENTS.md and CLAUDE.md did not carry the sentence; their hook install line now names the timeout.

**Consequence.** The probes run end to end through both CLI hooks with E8.20's folders (`packages/cli/test/hook-hook2.test.ts`).
