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
  - packages/core/src/plane/voice-lock-table.ts
supersedes: none
---

**What.** The voice path is recorded in the reason of the event that wrote the voice's version (`written through the voice path (card TW19)`), and `readVoice` reads it from the log.

**Why.** The review asked for a record the client cannot set. A side table of item ids was the other way; the event already exists, is chained (card E1.6) and is erased with the person scope, so the mark needs no new table.

**Result.** No schema change; the lookup is one read of the item's events.

**Consequence.** A reworded reason must keep the mark, or old voices stop drafting; the constant `VOICE_PATH_MARK` holds it.
