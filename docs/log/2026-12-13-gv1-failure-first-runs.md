---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/guard-route.test.ts
  - packages/server/src/workspace.ts
  - packages/core/test/property/invariants.test.ts
supersedes: none
---

**What.** Three failures on the way. The route test's inspector case expected the card's question to find the release freeze note, and then expected eve's freeze note too: the question finds nothing under Plane.read's match, and eve's write into `team:core` is denied, since she is not a member. The opener's first build declared `opened` twice in `openWorkspace` (a transform error before any test ran). The first whole run of the core project failed invariant 1, whose list of Plane methods did not yet hold `guard`.

**Why.** The expectations were written from the card, not the fixture; the name clashed with an existing local; the list is closed on purpose.

**Result.** The expectations now follow the fixture (finding `2026-12-13-gv1-finding-card-against-code`), the local is `logOpen`, and invariant 1 classifies the guard and checks it leaks nothing. Each suite passes.

**Consequence.** None.
