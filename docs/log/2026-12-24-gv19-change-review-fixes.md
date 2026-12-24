---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/src/log/snapshot.ts
  - packages/core/src/events.ts
  - packages/core/test/property/snapshot.test.ts
  - packages/cli/test/log-rebuild.test.ts
supersedes: none
---

**What.** The review's fixes: a cut saves a snapshot only after comparing the projection with the events (blocking finding); `openProjection` judges again under the lock; `engram log rebuild` opens without the open's rebuild; a snapshot above 2^27 characters is not saved; a restore with no epoch keeps the generation; ADR 0038's and ADR 0060's amendments, the module comment and the skill reworded. Under shred, a rebuild at open runs before the plane attaches its sealer, so tail items in person scopes hold no digest until the plane's handle refills them: harmless, noted.

**Why.** The independent review of card GV19.

**Result.** Each fix has a test that failed first. Pilot-run code edited: `log/rollup.ts`, `log/segment.ts`, `events.ts`, `log/snapshot.ts`, `log/projection-verify.ts`. Registered bytes: no registered run cuts; see the gates entry.

**Consequence.** None open.
