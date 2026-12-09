---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW42
chapter: design
pillar: distill
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/core/src/events.ts
  - docs/decisions/0046-replay-validation-source.md
supersedes: none
---

**What.** Two choices. The MCP's admission answers a person-content deny with its own `next:` line: final for the session, never reworded, split or paraphrased, the user told; whether to edit the procedure is the user's, and an edited version is replayed before it is presented. ADR 0046's amendment now says the same, so the two no longer disagree. Second, `itemsInScope` reads a scope's items through the events' scope indexes, not a new column, which would need a migration.

**Why.** The edit is the person's decision on the procedure, not an agent's rewording (no surface edits a procedure today, so no act is refused to the agent); every event that projects an item into a scope names it in `scope_to`. A plane test checks the reader against the whole projection after a widening.

**Result.** `agent-fixes.test.ts` checks the line under delegation; `promote-replay.test.ts` checks the reader for every scope.

**Consequence.** No schema change.
