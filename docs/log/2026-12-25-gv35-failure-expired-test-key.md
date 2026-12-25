---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/supersede.test.ts
supersedes: none
---

**What.** From 12:00 UTC on 2026-12-25 supersede.test.ts fails alone and under load alike, on every branch: "every authenticated session lists memory_supersede" gets no session.

**Why.** The test makes an API key whose expiry was written as 2026-12-25T12:00:00.000Z, and `engram mcp --http` judges a key at the wall clock, not at the test's clock. The key expired. It was first taken for machine load, among timeouts from the same run.

**Result.** The expiry is now 2099, the same line card GV22 changes on its branch, so the two merge without a conflict. The other tests that name a December expiry with a key or a grant were read: each gives its server a fixed clock.

**Consequence.** A key a test presents to a surface that reads the wall clock takes a far expiry.
