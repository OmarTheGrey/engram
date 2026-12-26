---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/defuse.ts
  - packages/gateway/test/defuse.test.ts
  - packages/tag/src/tag.ts
supersedes: none
---

**What.** One caller could stop the gateway answering anyone: 60,000 spaces after a `<` held the process for seconds.

**Why.** The memory tag's patterns try every way to split a run of spaces, so their work grows with its square; so does the scan across many text parts.

**Result.** Timed here at 47, 185 and 713 ms for 5,000, 10,000 and 20,000 spaces. The gateway has a scan of its own that reads back from each `engram`, equal to the tag's functions on 10,000 generated inputs, its steps counted and proportional.

**Consequence.** `packages/tag` is unchanged, and the AI SDK middleware and pi's context handler run those patterns over whole prompts: they have the same stall, reported to the orchestrating session for a card.
