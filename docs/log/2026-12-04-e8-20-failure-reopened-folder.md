---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/operations.test.ts
supersedes: none
---

**What.** The first run of the server test for a broken chain answered 200 where 400 was expected.

**Why.** The test reopened the workspace through a helper that made a new temporary folder, so the second workspace was empty and its erase had nothing to refuse.

**Result.** The helper takes the folder to reopen; the test then failed for the right reason before the fix existed (a mutant that skips the chain check) and passes with it.

**Consequence.** None beyond the test.
