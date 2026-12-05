---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW48
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/model/src/local-tools.ts
  - "make local-model-demo"
supersedes: none
---

**What.** The fix pass's first tool-turn grammar admitted only tagged calls and forbade an answer beginning `{"name"`; on GateMem's C5 session the model then wrote `{"name”: "memory_read", ...}`, a curly closing quote, and the turn ended as an answer with no governed read.

**Why.** Unconstrained, with Qwen's own template, the model writes this session's call bare, `{"name": ...}`, not inside `<tool_call>` tags: the system prompt asks for JSON answers. Forbidding that form pushed it one token sideways, not into the tags.

**Result.** The grammar now admits one bare call object as the whole reply, generated from the tools' schemas, and forbids an answer beginning `{"name` at all; the echo check guards the bare form.

**Consequence.** A grammar must follow the model's own habits.
