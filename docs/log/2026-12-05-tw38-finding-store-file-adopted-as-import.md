---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW38
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** The review of card TW38 named another road by which an agent's text can become grantable: a file dropped into a store folder.

**Why.** Card TW38 closes the keys an agent mints; what else lifts an agent's text above `model`?

**Result.** An agent with file tools can write a new file into a store's folder. The next read adopts it as `import`, with the store's owner as actor, whoever wrote it, since adoption cannot tell an agent's file from a person's (`packages/core/src/plane/adopt.ts`; ADR 0004's amendment of card RV4 caps it at `import`, never above). Under delegated authority the agent may then grant it as the owner, accepting it first where it is held. Only the PreToolUse hook guards a store folder, and only for Claude Code and Codex, by the paths a command names (ADR 0014 states that limit).

**Consequence.** Not changed by this card.
