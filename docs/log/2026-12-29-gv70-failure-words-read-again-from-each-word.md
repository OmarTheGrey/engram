---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV70
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/programs.ts
  - packages/core/test/unit/no-bypass-budget.test.ts
  - packages/cli/test/hook-time.test.ts
supersedes: none
---

**What.** Two of this card's rules did work that grew with the square of the command, and was not charged. The review found it.

**Why.** To say whether a word is run, the rule walked back over every number and option before it, and joined all the words again for each one after `-e`. The card's own shapes held no long command.

**Result.** `node x.ts 1 1 1 ...` took 42 seconds at 64 KB and 157 at 128 KB, 22 of them in the hook's short path, which nothing can end. Repeated `CDPATH` took 7 to 10 seconds at 4 KB. A command's words are now read once, and every rule charges. At 256 KB the check takes about two seconds and the short path under a third of one.

**Consequence.** The budget test grows eighteen shapes to 256 KB, and the real hook is given the worst.
