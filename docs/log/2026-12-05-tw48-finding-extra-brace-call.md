---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/model/src/local-tools.ts
  - packages/model/test/local-llama.test.ts
supersedes: none
---

**What.** Under node-llama-cpp's own function calling, the model twice wrote its first tool call as text with an extra closing brace: `{"name": "memory_read", "arguments": {...}}}`.

**Why.** Found by the review's Vulkan reruns; the first build's `recoverToolCalls` could not parse it, so the turn ended as an answer.

**Result.** The text is not JSON, so no reader can take it as a call without guessing. With the tool-turn grammar the model cannot write it: a call's object is generated from the tool's schema and must close where the schema closes. The reader still refuses it (a test holds the form, bare and tagged).

**Consequence.** No call is ever repaired from text.
