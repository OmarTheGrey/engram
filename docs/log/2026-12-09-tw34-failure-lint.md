---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW34
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/test/auth.test.ts
supersedes: none
---

**What.** `make lint` exited 2 on the branch as reviewed: biome refused the import order at line 24 of `packages/server/test/auth.test.ts` (`keyFile` before `KID`) and the formatting of the `actsSeen` helper added by the review's S2 commit.

**Why.** The S2 commit was not run through `biome check --write` before it was committed.

**Result.** `pnpm exec biome check --write packages/server/test/auth.test.ts` fixed both; `make lint` passes on the fixed branch.

**Consequence.** A review commit runs `make lint` as any other commit does.
