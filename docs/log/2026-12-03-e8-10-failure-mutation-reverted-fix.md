---
date: 2026-12-03
author: claude-agent
type: failure
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/diff.ts
supersedes: none
---

**What.** A mutation check of the visibility fix was undone with `git checkout` on `diff.ts` before the fix was committed, which also discarded the uncommitted fix.

**Why.** The restore command returns the file to its committed state, not to the state before the mutation.

**Result.** The edits were reapplied from the same script, the tests passed again, and the fix was committed before every later mutation.

**Consequence.** Commit before mutating.
