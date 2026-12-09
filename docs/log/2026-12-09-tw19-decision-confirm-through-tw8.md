---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/voice.test.ts
  - docs/decisions/XXXX-the-voice-profile.md
supersedes: none
---

**What.** Confirming a learned voice goes through card TW8's `/twin/confirm` as it stands: `twin_voice_confirm` finds the newest learned voice and runs `twin_confirm`'s flow; `engram twin confirm`, pi's `/engram-voice confirm` and the inspector's Confirm as mine are the person's own.

**Why.** The coordinator's instruction of 2026-12-09: card TW62 opens TW8's route to a delegated agent; this card does not change `confirm.ts`.

**Result.** Under delegation the tool is refused (`engram/confirm/delegated`) with a next line naming no command; under `confirmation.delegated: on` it confirms. A dependency on TW62: once it merges, the voice tool confirms under delegation with no change here.

**Consequence.** The one voice act an agent cannot finish today is TW8's, not this card's.
