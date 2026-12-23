---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - sdk/openapi.json
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/unit/plane/indexed-projection.test.ts
supersedes: none
---

**What.** The base moved while the branch waited for review: post-dogfood took GV40 (#343, #344). The branch was rebased onto 90d194299 without a conflict, although `sdk/openapi.json`, `packages/ui/src/api`, `read.ts`, `guard-plans.test.ts` and `indexed-projection.test.ts` changed on both sides.

**Why.** Cards land on post-dogfood while others are reviewed.

**Result.** `make api` was rerun and `make api-check` passes on the rebased branch; the core project (guard plans and the indexed projection included) and the server project pass.

**Consequence.** None beyond the rerun gates; migration 15 is still the next free id.
