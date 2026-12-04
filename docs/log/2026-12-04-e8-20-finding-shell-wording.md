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
  - docs/decisions/XXXX-cli-operations-through-mcp.md
  - docs/tasks/backlog.md
supersedes: none
---

**What.** The fix pass said the keys' owner-only files protect them from the agent's shell where the hook cannot see. That was false, and is corrected in ADR XXXX decision 8, the hook's comment, the backlog row and the finding of the shell gaps.

**Why.** The agent's shell runs as the same OS user as the files' owner; owner-only modes and access lists stop other OS users only.

**Result.** Each now says plainly: nothing protects the keys from the agent's own shell until card HOOK2 lands.

**Consequence.** Until HOOK2, an operator who needs the keys out of the agent's reach keeps them on another account or machine.
