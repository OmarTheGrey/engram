---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/verify.ts
  - packages/core/test/property/rollup.test.ts
supersedes: none
---

**What.** The first walk refused a stub chained under version 2: "event 1 is a rollup's stub under chain version 2". The rollup property found it on its first run.

**Why.** A stub's chain entry was written when the event was appended, before the cut's version entry moved the chain to 3, so a stub always sits under the older version.

**Result.** The check moved to the boundary: a boundary must be chained under version 3, it must name exactly the stubs that name it, and a stub no boundary names fails `links`. The property then passed.

**Consequence.** A stub is judged by the boundary after it, never by the version at its own entry.
