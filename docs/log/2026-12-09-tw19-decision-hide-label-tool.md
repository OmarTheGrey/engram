---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
  - packages/core/src/plane/voice.ts
supersedes: none
---

**What.** Hiding a draft's AI label is its own authority route, `/twin/voice/label-hidden`, and its own MCP tool, `twin_voice_hide_label` (confirm token, attested delegated); `/twin/voice/label` stays a content route that keeps the label for any model or delegate key. An agent's hiding sets a notice until the person marks it seen (`label_notice`, a column of migration 12's `voice_locks`).

**Why.** The route table puts one route on one side (card TW38): a content route lowers a delegate key to model, so the act needed an authority route, as the lock has.

**Result.** The twin toolset's budget rose to 3,900 characters for the eighth tool.

**Consequence.** Card TW62's generic plan may absorb it.
