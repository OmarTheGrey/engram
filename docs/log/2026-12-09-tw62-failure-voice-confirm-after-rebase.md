---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/test/voice.test.ts
  - packages/mcp/src/agent/tools.ts
  - docs/decisions/0070-the-voice-profile.md
supersedes: none
---

**What.** After the rebase onto card TW19, the mcp project failed twice. Card TW19's `twin_voice_confirm` called `twin_confirm`'s run without its plan step, so under card TW62 a delegated confirmation of a learned voice was refused (`engram/delegated/plan`), and the skill's voice loop expected a refusal. And three server tests compared `/viewer`'s answer field by field, so the new `minted` field failed them.

**Why.** Card TW19 was built before card TW62 opened confirmation; the viewer shape tests were not in the first run of the new tests.

**Result.** The voice test now asks for a plan, a confirm token and the act, refused under `confirmation.delegated: off` (committed failing first); the tool takes the plan step; the loop shows both calls; the tool joins the confirm-token list; ADR 0070 gains an amendment. The shape tests name `minted: false`.

**Consequence.** The twin toolset takes 3,857 of 3,900 characters.
