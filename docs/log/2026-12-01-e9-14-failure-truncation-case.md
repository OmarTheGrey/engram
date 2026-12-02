---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/receipt.test.ts
supersedes: none
---

**What.** The first truncated-tail test cut the last two chain entries and expected the head check to fail; it failed at the chain instead.

**Why.** The test's assumption about where the cut lands.

**Result.** The two entries were the report and the manifest: without the manifest, the redacted events' missing salts are unaccounted for, which `verifyChain` reports. Both are detections; the test now cuts one entry (head) and two (chain), and both are proof-of-concept cases.

**Consequence.** Nothing in the code changed.
