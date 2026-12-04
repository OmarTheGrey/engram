---
date: 2026-12-04
author: claude-agent
type: failure
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/no-bypass-posix.test.ts
  - packages/core/src/no-bypass.ts
supersedes: none
---

**What.** The first glob rewrite failed `no-bypass-posix.test.ts` (`cat memor*/a.md` passed).

**Why.** It compared the root's canonical path (realpath, which on Windows under the posix path module begins with the drive) with the word's merely resolved path.

**Result.** The word is now canonicalised as the roots are; the posix file passes, 246 no-bypass tests in all.

**Consequence.** Every comparison in the glob check is canonical on both sides.
