---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/pi-extension/test/plane.test.ts
  - packages/pi-extension/src/replay.ts
supersedes: none
---

**What.** The first pi test replayed a guarded session over a log seeded before the session, and the replay's guard returned nothing where the session's returned one item.

**Why.** A session replay rebuilds state from the session's own calls only; the seed writes were made outside it. The difference was in what was reachable, not in the guard.

**Result.** The replay check moved to a session that writes its own memory, two guards, no difference; the seeded test keeps its other checks.

**Consequence.** None for the code.
