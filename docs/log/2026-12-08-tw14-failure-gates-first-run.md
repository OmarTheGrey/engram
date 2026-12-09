---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/test/contract.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
supersedes: none
---

**What.** The first whole run of the core, server, view, UI and scripts projects failed two tests: the server contract test's "every route of the table was hit above", and core's gitleaks admission test "admission refuses a quadratic rule and a slow linear one".

**Why.** The new route had no case in the contract test, which holds every route to one call through the generated client; the admission test compares timings, and other builders ran suites on the machine at the same time.

**Result.** A `twinDisclosures` case was added to `packages/server/test/contract.test.ts` (69 of 69 alone); the admission test passed alone, unchanged (254 of 254).

**Consequence.** None beyond the added case.
