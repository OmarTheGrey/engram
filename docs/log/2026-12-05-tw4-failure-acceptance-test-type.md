---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW4
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/test/attestation-view.test.ts
  - "pnpm exec tsc -p tsconfig.json"
supersedes: none
---

**What.** Card TW4's acceptance test, as first committed, failed the type check.

**Why.** Its request helper returned the app's `fetch` answer, typed `Response | Promise<Response>`, where the test declared `Promise<Response>`; vitest strips types, so the test ran and failed only for the missing route.

**Result.** `tsc -p tsconfig.json` reported TS2322 at line 42. The helper was made `async` in the test's own commit, before any implementation, so the acceptance test the implementation meets is the one committed first; its assertions did not change.

**Consequence.** None.
