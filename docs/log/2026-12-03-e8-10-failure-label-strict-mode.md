---
date: 2026-12-03
author: claude-agent
type: failure
card: E8.10
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - test/e2e/scope-diff.e2e.test.ts
  - packages/ui/src/ScopeDiff.tsx
supersedes: none
---

**What.** The first Playwright runs failed: `getByLabel("Scope")` matched the viewer picker's "Member scopes" too, and with `exact` it matched nothing, since a label wrapping a select takes the select's option text into its accessible name.

**Why.** Wrapping labels around a select and an input with a hint inside gave each control a name longer than its label.

**Result.** The form now uses `label htmlFor` with ids from `useId`, so each control's name is exactly its label; the test reaches them by label and role, and passes 10 of 10.

**Consequence.** The screen's controls have the names a screen reader reads.
