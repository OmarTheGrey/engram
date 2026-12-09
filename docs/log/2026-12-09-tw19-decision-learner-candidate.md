---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/voice.test.ts
supersedes: none
---

**What.** A learner's voice (anyone but the person writing as user: the agent, a delegate key, the import actor) is always held as a candidate, even when the slot is empty, where card TW7 appends a guess active.

**Why.** The card asks for a `model` candidate; a voice is used to write as the person, so it waits for them. The person's own write replaces it (card TW7), and card TW8's confirmation makes it theirs.

**Result.** The acceptance test shows a learner's proposal as a candidate of kind model; the drafting path uses the newest guess only until the person has a confirmed voice, and says which it used.

**Consequence.** Only the voice slot behaves so; every other slot keeps card TW7's rule.
