---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/test/contract.test.ts
  - packages/core/src/dogfood.ts
  - packages/core/test/unit/dogfood-report.test.ts
supersedes: none
---

**What.** The first whole run of the touched projects after the fix pass failed two tests of 9,261: the server's contract test answered one ask twice, and the dogfood report's rule list lacked `engram/twin/answer/answered`.

**Why.** The fix pass ran its own files first; one answer per ask changed what a second answer gets, and each new `engram/` rule must join card E9.5's list.

**Result.** The contract test's second answer now supersedes the first, and the rule joined the list; both files pass, 133 tests.

**Consequence.** None.
