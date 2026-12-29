---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/hook-guard.ts
  - packages/cli/test/hook-guard.test.ts
supersedes: none
---

**What.** The watch passed on whatever the deciding process had said when it ended, half a line among it.

**Why.** A harness cannot read half an answer, and one that takes that for no decision lets the call go on. The hook before this card did the same.

**Result.** An answer counts once its line has ended. One cut short is taken for none, so the call is refused, and the block is left for `engram doctor` when it had been said.

**Consequence.** Found by a test of something else.
