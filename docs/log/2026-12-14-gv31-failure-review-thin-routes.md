---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/noninterference-kit.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---
**What.** Several routes were never really exercised: `distill`'s request failed its schema, `resolveConflict` only answered 404, `procedures` was empty, `checkProcedure` and `admitProcedure` only denied, `erase` and `recordKey` only refused, and the guard's adoption age never appeared.

**Why.** The shared history held nothing those routes act on, and no test asked whether a route reached its real branch.

**Result.** The shared history now holds a contradiction finding, a procedural candidate with a passing replay, a guess, two candidates for review, a key file and a background adoption on the kit's clock; the asker's own offboarding runs last. A route every call of which is a refusal or empty fails unless named with why (15 named, among them distill's 501 and the review-first routes no preset allows).

**Consequence.** A new route needs a request that reaches it.
