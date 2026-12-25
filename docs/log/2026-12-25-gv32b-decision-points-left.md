---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV32b
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/src/plane/write.ts
  - packages/core/src/events.ts
  - packages/server/src/guard-stats.ts
  - packages/server/src/app.ts
  - packages/core/test/unit/plane/governance.test.ts
supersedes: none
---

**What.** The points card GV32 left. Card GV10's text index is not rebuilt on a policy change: `partitionOf` holds an item's scope, class and stated labels only, never a policy input, and the policy change event's reason says so. Card GV18's read stub keeps `policy_sha256`, like every field but the reason (tested). The first guard after a start whose open recorded a policy change is counted under `after_policy_reload` in place of `first_after_start` (card GV23). An item given above version 2, or an event given at 3 naming no sha256, is stored at the lowest version that holds it.

**Why.** GV10's risk assumed the default level entered the partition; GV10 as merged reads it at fetch. Clamping keeps ADR 0002's "lowest version that holds it" true.

**Result.** `packages/core/test/unit/plane/governance.test.ts` covers the index, the stub and the clamp.

**Consequence.** ADR 0002's row and the glossary say so.
