---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW24
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - biome.json
  - packages/core/test/unit/plane/approvals-batch.golden.json
  - packages/core/src/dogfood.ts
  - packages/server/test/__parity__/model-operations.json
supersedes: none
---

**What.** Three gate failures on the way. `biome check --write` over `packages` reformatted the new golden JSON, so the byte-for-byte guard failed until the golden was made again at the base and listed among biome's exclusions beside TW16's. The dogfood report's rule list test failed until `engram/approval/closed` and `engram/approval/batch-delegated` joined `ENGRAM_RULES`. The pi and CLI parity suites failed on the shared snapshot: the staged canary is a candidate, so dana's read counts one more filtered as not active (10 of 12 candidates, was 10 of 11); the snapshot was updated from the pi suite.

**Why.** A golden made by `JSON.stringify` is not biome's layout; the rule list is checked against every `engram/` id in core's source; the snapshot pins the read's reason.

**Result.** Each passes after its fix; no rule or decision changed.

**Consequence.** A new golden file goes into biome's exclusions in the same commit.
