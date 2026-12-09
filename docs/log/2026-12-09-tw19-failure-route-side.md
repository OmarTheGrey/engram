---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/test/agent.test.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** The first fix for finding 5 sent `/twin/voice/label-hidden` through `twin_voice_label`, a content tool, and card TW38's test "each tool acts on its route's side" failed.

**Why.** A tool's acts must all be on its routes' side; a content tool's call lowers a delegate key to model.

**Result.** A separate authority tool, `twin_voice_hide_label`, with a confirm token; the test passes.

**Consequence.** Logged as the hide-label decision.
