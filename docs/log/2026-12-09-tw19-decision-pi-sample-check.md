---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/pi-extension/src/voice.ts
  - packages/pi-extension/test/voice.test.ts
supersedes: none
---

**What.** In pi, `twin_voice_learn` refuses a sample that is not a span of the user's own messages on the session's branch (`ctx.sessionManager.getBranch()`), before the plane is called.

**Why.** The card: "the session's model reads samples the person hands it". Over MCP the plane cannot see the conversation, so a sample is the calling agent's word; pi can check it, so it does.

**Result.** The layer 5 test refuses a made-up sample and writes the profile from the five the user pasted.

**Consequence.** An MCP learner's samples are trusted as stated, and its voice is a guess either way.
