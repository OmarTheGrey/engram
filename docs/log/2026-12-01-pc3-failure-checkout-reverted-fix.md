---
date: 2026-12-01
author: claude-agent
type: failure
card: PC3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/live.ts
supersedes: none
---

**What.** While mutation-checking the colon fix, a `git checkout` of `packages/runner/src/live.ts`, meant to undo the mutant, also undid the uncommitted fix itself.

**Why.** The fix had not been committed before the mutation, so the checkout restored the file to the last commit.

**Result.** The diff showed the file back at HEAD; the fix was applied again, its tests passed (20 in the file), and it was committed before anything else.

**Consequence.** Commit before a mutation check, then restore from the commit.
