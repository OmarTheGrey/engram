---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV68
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/walk.ts
  - packages/core/src/log/projection-verify.ts
  - packages/core/src/events.ts
supersedes: none
---

**What.** Which other parts of a cut held the whole log, measured on one log of a million events, each in its own process.

**Why.** Card GV68 asked not to assume the rollup was the only one.

**Result.** Before: verifying took 3.3 GB and 22 s, close to Node's default heap; comparing the projection 1.45 GB and 36 s, since it copied every event. After: 303 MB and 17 s, 404 MB and 15 s. The seal and the reading of cut files held everything too. The snapshot (51 million characters at 50,000 items, under its cap) and the rebuild (285 MB) were bounded already.

**Consequence.** What still grows is the projection: the comparison holds its words, and the snapshot its items up to the cap.
