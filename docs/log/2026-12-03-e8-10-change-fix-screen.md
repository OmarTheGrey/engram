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
  - packages/ui/src/visit.ts
  - packages/ui/src/ScopeDiff.tsx
  - packages/ui/src/App.tsx
  - packages/ui/test/scope-diff.test.ts
  - test/e2e/scope-diff.e2e.test.ts
supersedes: none
---

**What.** Review findings E8.10-5 to E8.10-8. Only a comparison up to now is kept as a visit (`visitToRemember`), and a kept visit the server refuses is forgotten and the default asked; the inspector reads no lanes on `#/diff`; a provenance is written with its hash, model and session entry; the point controls are named "From: Kind", "To: Kind" and so on; visits go through `packages/ui/src/visit.ts`, guarded against storage that throws.

**Why.** A look at history overwrote the visit; opening the screen recorded a read the screen never shows; two provenances could print alike; two controls shared a name.

**Result.** Unit tests for the visit rule, throwing storage and the provenance text; Playwright tests that opening `#/diff` appends no event, that names are distinct and that a past comparison keeps the visit. Each fails without its fix (13 of 13 pass).

**Consequence.** Leaving `#/diff` reads the lanes once.
