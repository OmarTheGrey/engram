---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/govern.ts
  - packages/ui/src/Log.tsx
  - packages/server/src/routes.ts
  - test/e2e/govern-review.e2e.test.ts
supersedes: none
---

**What.** The log page said Verifies, in green, over a log whose last events had been cut off, and called a checkpoint signed though nobody had checked its signature.

**Why.** The route checks that links follow one from the other. A shorter chain does too. Only a checkpoint kept outside the log, under a trusted key, shows a cut tail, and the page has neither.

**Result.** It now says the links are consistent and a cut tail is not detectable here, in a plain tone, names what engram log verify needs to say OK, and lists the statement's own notes. A broken chain is told by an error code, not by the refusal's words.

**Consequence.** Card GV24c's checkpoint list must keep these words.
