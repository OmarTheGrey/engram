---
date: 2026-12-03
author: claude-agent
type: change
card: E8.10
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/diff.ts
  - packages/ui/src/ScopeDiff.tsx
  - packages/ui/src/App.tsx
  - packages/ui/test/scope-diff.test.ts
  - fixtures/workspaces/diff/workload.json
  - test/e2e/scope-diff.e2e.test.ts
supersedes: none
---

**What.** The inspector's diff screen at `#/diff`: one of the viewer's scopes and two points (a time, an event seq, or the default), the counts in a live region, the added, removed and changed sections each a labelled region, a changed item's content through the item page's `TextDiff` and its other fields as a table; the view logic in `@engram/view`.

**Why.** Card E8.10's goal; shared view logic goes to `packages/view`, which the TUI can reuse.

**Result.** The Playwright acceptance on the diff fixture passes, 10 of 10: 2 added, 2 removed, 1 changed, 1 unchanged between 2026-11-01 and now; the note valid only between the points and the held candidate in no count; a refused viewer; the next visit's start. 10 view and data tests pass.

**Consequence.** CLI and TUI parity is a backlog row.
