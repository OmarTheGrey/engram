---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV36
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/stream.ts
  - packages/gateway/src/strict.ts
supersedes: none
---

**What.** `strict` writes every chunk itself from a short list of fields, refuses tools, JSON formats and log probabilities, and calls no model when nothing was released.

**Why.** Passing an upstream's chunk with its prose replaced would leave reasoning, tool calls, a log probability or an unknown field carrying what was withheld.

**Result.** A test puts a secret in eight other places of a stream and finds none in the reply.

**Consequence.** A team answer through `strict` is prose only. The first token waits for the first cited sentence to end.
