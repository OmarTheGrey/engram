---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV57
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/own-server.ts
  - packages/core/test/db/own-server.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/bench/guard-deadline.test.ts
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** guard-harness.test.ts and guard-deadline.test.ts each run on an embedded server of their own. ENGRAM_PG_URL and ENGRAM_PG=skip hold as before. A start that fails now says why at once and deletes its folder; card GV21's retried removal is taken word for word. guard.ts's comment names both waits.

**Why.** docs/log/2026-12-26-gv57-finding-what-drop-waits-for.md.

**Result.** The same eight files, five workers, arms alternating: longest DROP 182.9 and 165.4 seconds before, 5.5, 5.0 and 3.4 after; wall time 396 and 293 seconds before, 245, 167 and 192 after; 460 tests passed each time. No limit raised, no test skipped or weakened. Pilot-run code edited: none. Registered bytes: none can move.

**Consequence.** Each file starts one more server.
