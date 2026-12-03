---
date: 2026-12-03
author: claude-agent
type: failure
card: E1.6c
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/replay/items-at.test.ts
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/doctor-review.test.ts
  - packages/cli/test/operator-key.test.ts
  - packages/cli/test/tui/access.test.ts
supersedes: none
---

**What.** Whole-project runs under the shared machine's load failed five tests this card does not reach: `items-at.test.ts` on Postgres in `@engram/core`, and four in `@engram/cli` (doctor, doctor review, operator key, the TUI's Letta write), each "Test timed out in 30000ms".

**Why.** About ten agents share the machine; the timeouts are in doctor's checks, Letta's git and Postgres replay, none of which calls the verifier.

**Result.** `pnpm exec vitest run --project @engram/core`: 1 failed of 4296; the file alone, 12 of 12 passed. `--project @engram/cli`: 4 failed of 1293; the four files alone, 104 of 104 passed.

**Consequence.** Load, not this change; listed for the orchestrator's serial `make test`.
