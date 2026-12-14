---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/withheld-reach.test.ts
  - packages/core/src/plane/procedures.ts
  - packages/core/src/portable.ts
supersedes: none
---
**What.** `PR.md` was committed at the repository root by a `git add -A`, and the two unconditional core fixes had no core unit test.

**Why.** The worktree's ignore rules did not cover `PR.md`; the fixes were shown only through the served property.

**Result.** `PR.md` is out of the branch (`git rm --cached`) and excluded locally. `packages/core/test/unit/plane/withheld-reach.test.ts` checks that the procedure check of a withheld item answers as for an unknown id and that the subject access report does not count a withheld granted item; both fail on the code before the fixes (seen by restoring the two files from the base) and pass after.

**Consequence.** Commits name their files.
