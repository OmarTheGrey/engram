---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW8
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/kit.ts
  - packages/mcp/test/skill-calls.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** An MCP tool's error result spreads the plane's answer over its own structured `outcome`, so an answer with a field of that name overrides the tool's word: the skill's example read `denied` where the convention says `deny`.

**Why.** `errorResult` writes `{ outcome, ...structured }`; the confirmation's answer has its own `outcome` (confirmed, held, unchanged, denied).

**Result.** `twin_confirm` moves the plane's word to `confirmed` in its structured content; the skill's example passes.

**Consequence.** A later tool whose route answers an `outcome` does the same.
