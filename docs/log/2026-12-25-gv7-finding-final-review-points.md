---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV7
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read-reason.ts
  - packages/server/src/routes.ts
  - packages/core/test/property/deadline.test.ts
  - packages/core/src/items.ts
supersedes: none
---

**What.** The final review's non-blocking points. (1) read-reason.ts's GuardMark doc calls `cut.of` the admitted items it cut from; under a deadline it is the ranked count, which can differ from `candidates.admitted`. (2) Why-not's surface texts name only fetch-cut and cap-cut, not rank-cut: routes.ts's explain-absent summary (so sdk/openapi.json), contract.ts, the MCP tool's description and registry.ts. (3) The thirteenth property's core path has no read limit, so the deadline-dependent "cut by the read limit" count is not property-checked. (4) The projectionOverride reach path ignores `left`; only GV3's oracle reads take it.

**Why.** Recorded for a later card.

**Result.** None blocks.

**Consequence.** The round's next follow-up card: (1) "the `of` items ranked (all admitted unless a deadline cut the rank)"; (2) one clause per surface; (3) `limit` in the core path's arbitrary; (4) a comment.
