---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV40
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/cli/src/registry.ts
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/skill/engram/references/loops.md
supersedes: none
---

**What.** The kit's `recall(text)` stays a read; `recall(text, options)` is a typed overload that calls `POST /guard` and returns `GuardedRecall` with `decision_id` in place of an event. `engram guard --candidate <id>` (repeatable) was added though the card names no CLI. `memory_guard`'s description was reworded to stay under 300 characters, dropping "when there is one" and "Structured: decision_id, rules".

**Why.** A guard answers no event (ADR 0073, decision 3), so a recall through it cannot return one; an overload keeps every existing caller's types. Every capability on every surface (the builder brief); the CLI flag is a few lines over the same route. The per-tool budget is tested.

**Result.** Each surface has a test; the skill example saves the admitted item.

**Consequence.** The AI SDK middleware can take a retriever later with no kit change.
