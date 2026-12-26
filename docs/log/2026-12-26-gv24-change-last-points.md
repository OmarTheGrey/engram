---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/Findings.tsx
  - packages/ui/src/Knowledge.tsx
  - packages/ui/src/console/Time.tsx
  - packages/view/src/govern.ts
  - packages/ui/test/times.test.ts
  - packages/view/test/govern.test.ts
supersedes: none
---

**What.** Four points, made on the rebase onto card GV34. The versions' line says two stand side by side only when they do. A finding's usual action is said once, beside the choice. An id in a sentence the console composes is drawn short, the whole kept in the text and on hover; words the log recorded are left as recorded. Guard latency gives the counts admission control keeps since card GV22, overload and rate, in place of a line saying overload was not measured.

**Why.** The orchestrating session's reading of the pictures, and card GV22, which made the old line false.

**Result.** Unit tests for each sentence; findings.e2e.test.ts now asks for the recommendation beside the choice and its absence below it, since the sentence it asserted is gone.

**Consequence.** The policy history and the audience, which the stack adds, are listed in card GV24b, not shown yet.
