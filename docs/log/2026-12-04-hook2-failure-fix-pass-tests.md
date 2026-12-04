---
date: 2026-12-04
author: claude-agent
type: failure
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - packages/core/test/property/no-bypass-reach.test.ts
supersedes: none
---

**What.** Four tests written in the fix pass were wrong: a probe naming `engram` was refused by the store check, not the path check, so a route assertion failed; the property's `replace` read `$'` in a path as a replacement pattern; its benign side compared a wrapper by identity through a new arrow; and a pinned cost `ln -s ../shared x` reaches nothing protected.

**Why.** Test construction, not the check.

**Result.** The probe reworded, a function replacer, the wrapper shared, the cost changed to `ln -s .. up` (and in ADR 0014).

**Consequence.** The property asserts any refusal; it passes at 4,000 runs.
