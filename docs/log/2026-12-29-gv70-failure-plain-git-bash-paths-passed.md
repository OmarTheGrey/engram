---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV70
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/no-bypass-names.test.ts
  - packages/core/src/no-bypass.ts
supersedes: none
---

**What.** On Windows, `cd /c/Users/me && cat .engram-keys/x` and `cat /c/Users/me/.engram-key*/x` in Git Bash passed the check.

**Why.** Git Bash's drive path was mapped where a plain word is judged. The folder a `cd` names and a word with a glob were resolved by code of their own, which took `/c/Users` for a folder `c` on the current drive. Card HOOK2's tests run on made-up POSIX paths, where the two agree.

**Result.** Found by looking for relatives of the review's spellings. Every word, glob and folder moved to is now resolved by one function.

**Consequence.** Unlike the rest of this card it needed no trick: it is the way an agent in Git Bash writes a path. Whether one was read so before is not known, since a call let through leaves no event.
