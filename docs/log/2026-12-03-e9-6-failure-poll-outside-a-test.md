---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.6
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - test/e2e/procedures.e2e.test.ts
supersedes: none
---

**What.** The first e2e run failed in `beforeAll`: `expect.poll()` must be called inside a test.

**Why.** The page's login waited with a poll in the setup hook.

**Result.** It waits on the locator instead (`filter({ hasText }).waitFor()`); 5 of 5 pass.

**Consequence.** None.
