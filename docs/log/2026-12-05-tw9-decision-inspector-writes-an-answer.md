---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/ui/src/data.ts
  - packages/ui/src/Interview.tsx
  - test/e2e/twin.e2e.test.ts
supersedes: none
---

**What.** The inspector writes an item for the first time through a route of its own, `POST /twin/interview/answer`, as the viewer with source `user`, on the viewer's own person lane only.

**Why.** The brief allowed the smallest write the interview needs. The generic write route would have put the item's assembly and the replace rule in the browser.

**Result.** `answerInterview` in `packages/ui/src/data.ts` sends the viewer's typed words; the plane builds and decides the item. Under `--insecure-loopback` the viewer is self-asserted, as the grants editor's already is (ADR 0027 decision 5); with credentials the key's source is used (ADR 0042). The e2e test checks one user-sourced write per saved answer.

**Consequence.** Card TW10's profile screen adds corrections on routes of its own.
