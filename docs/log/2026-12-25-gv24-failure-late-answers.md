---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/console/live.ts
  - packages/ui/src/ViewAs.tsx
  - packages/ui/src/ScopeDiff.tsx
  - test/e2e/govern-review.e2e.test.ts
supersedes: none
---

**What.** On View as, a slow answer about one actor replaced a newer one about another, under the newer form. Scope diff did the same: the comparison of the scope left behind landed under the scope chosen since.

**Why.** A load an act starts had no guard, where a load on arrival had one. The second was found by looking for the same fault on every page that loads on input.

**Result.** One helper tells whether a load is still the newest. View as, scope diff, the batch plan, a procedure's replay check, the twin profile and Ask a twin use it. Both races have a browser test that failed first.

**Consequence.** Nothing of one viewer stands under another either: pages are keyed by the whole viewer.
