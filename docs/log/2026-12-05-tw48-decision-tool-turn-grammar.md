---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW48
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/model/src/local-tools.ts
  - packages/model/src/local-llama.ts
  - packages/model/test/local-llama.test.ts
supersedes: none
---

**What.** How a local tool turn is asked and read; decided by the orchestrating session under the lead's delegation of 2026-12-03.

**Why.** The review asked for a scene that makes the governed read every time.

**Result.** node-llama-cpp's function calling is dropped for tool turns. The prompt is rendered here in Qwen3's ChatML with the hermes tools, the template's markers special tokens and every message's text plain text, and completed under one grammar: tagged calls, one bare call object as the whole reply, or an answer beginning with neither `<tool_call>` nor `{"name`. The bare form is kept, against the review's "tagged only", because Qwen writes its calls bare under GateMem's JSON-answer prompt even unconstrained; an echo check replaces the tag as the guard. A malformed reply is asked again under the same seed, three times, then fails closed.

**Consequence.** Other model families need their own format.
