---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/core/src/plane/batch.ts
supersedes: none
---

**What.** Two consequences met. The kit never sends a deadline (card GV35 adds it), so a null decision id can only come from another caller's request; it now throws rather than tag a recall with no decision. And a batch decides on a snapshot outside the lock, then commits in one transaction for every member, so no single guard's deadline can bound that wait: a deadline guard takes the single path.

**Why.** Both came from the nullable decision id and the batch's shared commit.

**Result.** Stated in guard.ts and the kit.

**Consequence.** Card GV35 handles the kit's empty context.
