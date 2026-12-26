---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/supersede.test.ts
supersedes: none
---

**What.** `packages/cli/test/supersede.test.ts` began to fail on 2026-12-25 at 12:00 UTC, on every branch, in "every authenticated session lists memory_supersede".

**Why.** Its API key expired at that moment, and `engram mcp --http` judges a key by the wall clock, not the test's fixed one. The card's change has no part in it.

**Result.** The key now expires in 2099 and the file passes. The other tests with keys that expire on 2026-12-29 (`packages/mcp/test/auth.test.ts` and `attestation.test.ts`, the server's and the end-to-end ones) pass a fixed clock, so they do not share the fault.

**Consequence.** Other branches fail this test until they take this change.
