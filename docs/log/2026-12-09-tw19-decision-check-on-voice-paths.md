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
  - packages/core/src/twin/voice.ts
  - packages/core/src/plane/voice.ts
supersedes: none
---

**What.** `validateVoice` runs on three paths: `writeVoice`, the keyed write of the voice slot whoever calls it (`writeFact`, so `twin_fact` and `memory_write` with a facet are checked too), and the drafting path (`checkVoiceItem`). Never in `evaluate.ts`.

**Why.** The card forbids a write-gate guard: it would sit on every registered condition's write path. Putting the check in `writeFact` closes the side door the card names (a voice-shaped item written past the voice path) for keyed writes; a plain `memory_write` of the record is caught when drafting.

**Result.** A refusal is one deny event, `engram/twin/voice/invalid`, naming fields and rules, never text. A learner's exemplar outside the voice path is refused as uncited.

**Consequence.** `writeFact` gains an optional sixth parameter, the voice path's context; no other slot changes.
