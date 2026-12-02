---
date: 2026-12-02
author: claude-agent
type: failure
card: E9.9b
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/replay/rebuild.test.ts
  - "ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/core"
supersedes: none
---

**What.** The whole core project after the review fix pass and main's merge: 4164 passed, 1 skipped, 1 failed, `rebuild.test.ts > postgres > rebuild equals incremental for any event sequence`, "Test timed out in 30000ms".

**Why.** The known flake: the embedded Postgres property test exceeds the shared 30 s timeout under the machine's load; this pass changed no replay code.

**Result.** Rerun alone, 2 of 2 passed. `make test-invariants` 23 of 23, `make lint` and `make lint-docs` passed.

**Consequence.** Nothing changed; the orchestrator's serial run is the check.
