---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.9c
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/replay/rebuild.test.ts
  - "ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/core"
supersedes: none
---

**What.** The whole core project: 4304 passed, 1 skipped, 1 failed, the known Postgres case of `rebuild equals incremental` timing out at 30 s.

**Why.** Load on the shared machine; the test does not touch grants.

**Result.** Rerun alone: 2 of 2 passed.

**Consequence.** None; card FLAKE owns the rebuild timeout.
