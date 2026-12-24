---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/core/src/plane/principal.ts
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: none
---

**What.** `reach_epoch.gen` counts rebuilds; every `rebuild()` moves it, and the principal snapshot's identity reads it (`REACH_KEY_SQL`), appended only when above 0.

**Why.** Card GV52's row 9: a rebuild elsewhere appended no event, so a long-lived handle kept serving reach from rows a rebuild repaired. Generation 0 leaves the identity as card GV50 made it, so the log's first event, which writes the row, moves nothing.

**Result.** A rebuild on another handle makes this handle build again rather than hit; without the bump the test fails (red check). `guard-plans.test.ts` holds the statement to an index seek.

**Consequence.** Row 9 closed.
