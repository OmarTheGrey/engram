---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/crypto/seal.test.ts
supersedes: none
---

**What.** Four first drafts of tests failed on wrong assumptions: plaintext checked after the redaction had erased it, a leak check matching the sealed JSON's own keys, the chain kept before migrating, and a promotion assumed to keep its id.

**Why.** Test first: each failure was in the test, not the code.

**Result.** Each test was corrected to the plane's actual behaviour; the code was not changed for them.

**Consequence.** Nothing.
