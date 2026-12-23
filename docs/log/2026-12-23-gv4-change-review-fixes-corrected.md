---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/src/events.ts
  - packages/core/src/plane/offboard.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/guard.ts
  - packages/core/test/property/principal-snapshot.test.ts
  - docs/architecture.md
supersedes: docs/log/2026-12-23-gv4-change-review-fixes.md
---

**What.** The review's fix pass. Closed: the blocking stale snapshot (dropped on its handle's reach-changing event, rebuild and offboarding, and at another handle's next resolve); the dead `holders` and `granted` fields; the row bound's test (`setPrincipalBounds`); the property's consent, adoption and approval operations; the timing comment on a refused snapshot. Logged, not changed: the cross-handle rebuild limit and the residue (finding entry), the epoch timing channel (open for card GV8). Rebased on card GV40: in `read.ts` a guard over candidates, like a read by id, takes no snapshot.

**Why.** The independent review of 2026-12-23.

**Result.** The card's acceptance file: 15 tests on SQLite and embedded Postgres, exit 0. Pilot-run code edited: events.ts, offboard.ts, read.ts (a comment). Registered bytes: the drops change no answer, event or statement count; gates rerun on the merge step's rebased head, squashed into 0218c55aa (#347).

**Consequence.** Corrected by card GV52: no uncommitted file is cited.
