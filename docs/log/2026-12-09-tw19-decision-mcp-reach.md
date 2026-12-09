---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/src/skill.ts
  - packages/mcp/skill/engram/references/loops.md
supersedes: none
---

**What.** Everything the card adds is an MCP tool or prompt: eight tools (the eighth, `twin_voice_hide_label`, from the review), and two prompts (`engram_twin_voice`, `engram_twin_draft`) that serve core's learner and drafting text, the same words as pi's templates. No exception is claimed.

**Why.** The lead's words of 2026-12-09 and the round 3 addendum's MCP section.

**Result.** An MCP surface test per tool (`packages/mcp/test/voice.test.ts`), leak probes for each, and a skill loop whose eight calls run through the MCP client.

**Consequence.** The plane still calls no model: the MCP client's model learns and drafts, and the tools check and label what it wrote.
