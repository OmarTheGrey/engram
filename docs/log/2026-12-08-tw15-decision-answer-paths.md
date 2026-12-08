---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW15
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/tag/test/twin-answer.test.ts
supersedes: none
---

**What.** The definition offers four answer paths, each with its own label sentence and the same second sentence: `evidence` ("gathered this from what Dana shared with you"), `answer` (the card's wording, "wrote this from what Dana shared with you"), `refusal` ("sent this reply") and `draft` ("drafted this on Dana's behalf"), then "Dana has not reviewed it."

**Why.** ADR 0063 decision 9 labels "a twin's answer or draft"; one wording would say a model wrote evidence no model touched, and "from what Dana shared with you" on a refusal would be false for a person who does not exist.

**Result.** The label is the first line on every path. The stamp's `generated` and `model` tell the paths apart: only `answer` and `draft` name a model.

**Consequence.** Cards TW17, TW19 and TW43 choose a path, not a wording.
