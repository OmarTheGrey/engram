---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/mcp/src/agent/kit.ts
supersedes: none
---

**What.** An MCP answer in words carries no structured content; an answer in data carries it as the text's own JSON; records leave out what says nothing.

**Why.** An agent pays for each byte it is given. Indentation was a third of each JSON text, and an item beside its event repeated its id, scope, version of the schema and the store's key.

**Result.** ADR 0060 is amended. The list keeps every tool, argument, annotation, reason and rule.

**Consequence.** A program that read `structuredContent` of a read, a plan or a refusal reads `_meta["dev.engram/answer"]`; `answerFields` reads either.
