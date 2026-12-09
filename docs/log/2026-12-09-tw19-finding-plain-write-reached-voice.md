---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/voice.ts
  - packages/core/src/plane/voice-lock-table.ts
  - packages/server/test/voice.test.ts
supersedes: none
---

**What.** The review found that a model key's plain `POST /items` of a voice-shaped record landed active, and `readVoice` drafted from it, even while the person's voice was locked: a fabricated exemplar reached `/twin/voice/prompt` and `twin_voice_confirm`.

**Why.** The drafting path chose any guessed item of the voice shape; the voice path's checks ran only on the paths that wrote through it.

**Result.** Closed: a guess is used only while unlocked and only when the event that wrote its version records the voice path in its reason, read from the log (`viaVoicePath`), never from the client-set `provenance.ref`. Tested by a plain write, an import actor's write and `Plane.write`.

**Consequence.** Any later check that a shape needs must also say which path made it.
