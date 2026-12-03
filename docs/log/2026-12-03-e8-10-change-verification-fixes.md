---
date: 2026-12-03
author: claude-agent
type: change
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/diff.test.ts
  - packages/core/test/unit/diff.test.ts
  - packages/view/src/diff.ts
  - packages/ui/src/ScopeDiff.tsx
  - test/e2e/scope-diff.e2e.test.ts
  - sdk/openapi.json
supersedes: none
---

**What.** Verification findings V-2 to V-6. The property's oracle decides which events the member sees itself (naming its scopes, or moving an item out of one, the previous version found by `itemsAt`), with guards for moves out, a second scope, folds holding unseen events and time points. A refused comparison is shown and keeps From and the kept visit, unless the server refused the kept visit itself as after now (`forgetsVisit`). The contract's point and side descriptions say what the sides report (`make api`). Unit tests pin an unseen later event not cutting a time point and a reversal by seq at one judged time. The reversed-refusal entry's consequence is corrected.

**Why.** Each was a claim or a branch no test held.

**Result.** Each new test fails on its mutant; the property fails when the diff ignores moves.

**Consequence.** None beyond the tests and texts.
