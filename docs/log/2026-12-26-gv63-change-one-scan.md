---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV63
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/tag/src/openers.ts
  - packages/tag/src/tag.ts
  - packages/tag/test/openers.test.ts
  - scripts/test/tag-patterns.test.ts
supersedes: none
---

**What.** One scan defuses the memory tag's openers for the pi extension, the AI SDK and, once card GV36 is in, the gateway, in work that grows with the text. A test measures every pattern left in the tag.

**Why.** The patterns it replaces held a process for seconds on one message of spaces.

**Result.** The output is unchanged on 60,000 generated texts and, in the card's review, on 700,000 more.

Pilot-run code edited: packages/tag/src/tag.ts, and packages/tag/src/openers.ts, which it now calls.

Registered bytes: the 19 configs of RUNNER_FIXTURES replayed from their cassettes with no miss, and GateMem's fixture run, whose summary and predictions are the bytes of post-dogfood's; none moved.

**Consequence.** Whichever of this card and GV36 lands second removes the gateway's copy; both cards say so.
