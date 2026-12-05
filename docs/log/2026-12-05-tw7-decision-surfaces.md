---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW7
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/cli/src/commands.ts
  - packages/mcp/src/agent/tools.ts
  - packages/ui/src/Profile.tsx
  - docs/decisions/0060-mcp-agent-profile.md
supersedes: none
---

**What.** `engram write --facet --key` is the keyed write by default; `--keep-both` keeps card TW6's plain write; `--replaces` names a list's fact. `POST /twin/facts`. The MCP tool `twin_fact`, and `memory_write` with a facet routed to the same route. Decided by the orchestrating session.

**Why.** A flag the person must remember would leave the old pile-up as the default; an agent's plain tool would bypass the rule.

**Result.** Every surface reaches `writeFact`. The id is minted by the plane unless given; an id the writer can read refuses the call. `--file` gives grants only. The inspector's profile panel gains an "as of" time, so a closed value shows again; the terminal screen already had one. Each waiting candidate shows its proposal's line.

**Consequence.** `engram check` still reports the gate's decision only.
