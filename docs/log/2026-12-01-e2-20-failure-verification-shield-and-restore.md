---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.20
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/property/ceiling.test.ts
  - packages/core/test/unit/policy/cases.test.ts
supersedes: none
---

**What.** The verification of the fix pass found two more widenings `policy diff` passed.
- N1: the floor turned on under protect_trusted with no evicting budget. A user-claimed unattested write is then recorded at external, and a tool may rewrite it, where the ceiling records user and denies the tool (engram/write/downgrade).
- N2: drift added over a ceiling without it, or a lower min-trials. Plane.revalidate then restores a drift-retired procedure the ceiling leaves retired.

**Why.** N1's check reasoned only about eviction victims. The property never drew an item an earlier write recorded under the policy, nor a restore.

**Result.** Both are now flagged, with unit cases that fail without each. Two new deciders, `rewrite` (judgeWrite twice) and `restore` (`restoresOnDrift`, extracted from Plane.revalidate), fail on three dimensions against the previous diff.ts.

**Consequence.** No bundled policy sets drift, and medium-trust is already not within medium, so h1-policy-cases does not move for these.
