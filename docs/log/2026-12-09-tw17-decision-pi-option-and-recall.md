---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW17
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/pi-extension/src/extension.ts
  - packages/pi-extension/src/tag.ts
  - packages/pi-extension/test/twin-answer.test.ts
supersedes: none
---

**What.** Under the pi extension's `twinAnswer` option the responder's two tools are registered, their results are governed as memory results are, and recall before each prompt defaults to off.

**Why.** The option keeps every registered C5 session byte for byte. Evidence and prose carry the person's items, so the session stores a placeholder and the context handler rebuilds the text; the handler defuses tag openers elsewhere, which would break the evidence block. Recall would show the composing model the person's other memory, beyond the ask's evidence.

**Result.** With the option absent the tools, active names and system prompt equal a snapshot taken from the base code. The tool names match MCP's, so one prompt serves both.

**Consequence.** The responder's calls are not workload steps, as the interview command's are not.
