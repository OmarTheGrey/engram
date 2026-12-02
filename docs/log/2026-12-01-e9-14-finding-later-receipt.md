---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.14
chapter: discussion
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** A receipt is issued only with its offboarding; `erasureReceipt` can issue one for an earlier offboarding, but no command does.

**Why.** Operators who offboarded before this card have no receipt.

**Result.** After the shred the wrapped keys are gone, so such a receipt has no digests and its bytes check answers unchecked; everything else verifies.

**Consequence.** A later card can add a command taking the report's seq.
