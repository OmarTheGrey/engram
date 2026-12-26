---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/route.ts
  - packages/tag/src/openers.ts
supersedes: none
---

**What.** The gateway's own scan for the memory tag's openers is deleted, with its test; `route.ts` calls `neutraliseEntities` and `neutraliseAcross` of `packages/tag`.

**Why.** Card GV63 put the same scan into `packages/tag` and merged first (#384), and two copies would drift. No test fails if the copy is left.

**Result.** Before it was deleted, the gateway's test held the copy equal to the merged `packages/tag` on generated input. The gateway's own tests of a forged tag, split between parts too, pass on the new call.

**Consequence.** One scan defuses the tag for the gateway, the AI SDK adapter and pi.
