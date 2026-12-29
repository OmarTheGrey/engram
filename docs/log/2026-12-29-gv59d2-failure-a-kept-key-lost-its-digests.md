---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/former-contents.ts
  - packages/core/test/property/approval-tables-parity.test.ts
supersedes: none
---

**What.** Under shredding, a person's confirmations could be counted short after an offboarding whose store had failed.

**Why.** Such an offboarding keeps the item it could not delete, and the data key with it. The tables dropped the digests of what the person had said sealed at every report, whether or not it shredded the key. The log still opened those words and counted them. The review of the second change found it.

**Result.** The digests go only when the report says the key is gone, in the append and in the fill. The review's comparison of three logs with one history, stores that fail among it, is kept as a test.

**Consequence.** A report's words about the key are now read by code, so they are made in one place.
