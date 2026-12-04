---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.20
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/hook.ts
  - docs/tasks/backlog.md
  - docs/decisions/XXXX-cli-operations-through-mcp.md
supersedes: docs/log/2026-12-04-e8-20-decision-hook-secrets.md
---

**What.** Review finding E8.20-5: the hook let through shell commands whose paths the shell computes: `$HOME` and `USERPROFILE` expansion, globs, command substitution, `grep -r ~`, `find ~ -exec`, `tar` of the home (probe p5).

**Why.** Core's `shellBypass` reads the paths a command names; a hook sees the command, not what the shell will expand it to.

**Result.** Outside this card, as decided: ADR XXXX decisions 8 and 9, the hook's comment, AGENTS.md and the MCP README now state the limit plainly (a hook cannot see a path a shell computes), and a backlog row names each probe for a core card.

**Consequence.** Until core's fix, the keys' owner-only files are their protection against the agent's shell.
