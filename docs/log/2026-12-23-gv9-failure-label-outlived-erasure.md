---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/redact.ts
  - packages/core/src/log/chain.ts
  - packages/core/src/log/verify.ts
  - packages/core/test/db/schema-v2.test.ts
  - packages/core/test/unit/log/drift.test.ts
supersedes: none
---

**What.** The review found that an offboarding kept an erased item's label: `redacted()` spread the item, so the log still said `person:x` held a `sensitive` `health` memory, and the chain's skeleton committed the label in clear, so a later redaction would have broken every labelled event's verification.

**Why.** The build added the label to the item without asking what an erasure does with it; the drift test generated no labelled events.

**Result.** Fixed in this branch: the label is a committed part where an item holds one, the redaction drops it, and a test on both backends offboards a labelled item and verifies OK. The drift test now generates labels; editing, removing or adding one without an erasure fails verification.

**Consequence.** No erased person's label survives in the log.
