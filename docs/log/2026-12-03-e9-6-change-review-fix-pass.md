---
date: 2026-12-03
author: claude-agent
type: change
card: E9.6
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/plane/procedures.ts
  - packages/server/test/procedures.test.ts
  - packages/ui/test/procedures.test.ts
  - test/e2e/procedures.e2e.test.ts
  - fixtures/workspaces/procedures-review/policy.yaml
  - packages/view/test/procedures.test.ts
supersedes: none
---

**What.** The review's fixes: admission in place only (E9.6-1); no queue for an actor not user-sourced (E9.6-2); a procedural leak canary (E9.6-3); the reviewer, release, pin and Reject tested above core on a new review fixture (E9.6-4); docs, wording, accessibility, view tests and the 403 text (the rest).

**Why.** Review of 2026-12-03, `scratchpad/review-e9-6.md`.

**Result.** Each fix has a test that fails without it: the route's pass-throughs (B, C, D), the client's `review` on admission (K2), drift presentations (H), the in-place check, the agent filter and the scope filter (the leak suite) are killed. The client's `review` on the check (K1) is killed in Chromium only; the client's `reviewed_version` (K3) survived until the last pass added its UI test. Core 12, server route 13, UI 7, view 8 and e2e 6 tests pass.

**Consequence.** `h1-leakage` moved again (`measurement-leakage-row-fix-pass`).
