---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW17
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/twin-answer.ts
  - packages/core/src/plane/disclosures.ts
supersedes: none
---

**What.** The record is the answer given, prose or the refusal, as one episodic `model` item in the person's own scope, written through the write gate with a reason only `answerTwin` writes; an answer the gate does not land active is not given.

**Why.** ADR 0063 decision 10 wants every answer in the owner's record, so an answer that cannot be recorded must not leave. The words are a model's whoever submits them, so the writer's source is model even for the person; the refusal is recorded too, since it is what the asker was told.

**Result.** A held record (`held`) and a refused one (`denied`) give no text. `twinAnswerIn` reads an answer from its event as card TW8's confirmation is read, so a copied ref makes nothing an answer (tested).

**Consequence.** Card TW18 replaces `twinAnswerHold`, the seam inside the write slot.
