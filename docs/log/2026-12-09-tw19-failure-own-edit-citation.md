---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/voice.ts
  - packages/core/test/unit/twin/voice.test.ts
supersedes: none
---

**What.** The person's own edit with no samples was refused: its exemplar cited `s1`, which the edit did not hand over (`unknown_sample`).

**Why.** The first rule matched every cited exemplar to a sample, whoever wrote.

**Result.** A citation is checked when the writer is a learner or the call hands samples over; the person's own edit with none keeps its exemplars as their words. The owner's write replaces a locked voice, as the card asks.

**Consequence.** A learner's exemplar is always matched to its sample.
