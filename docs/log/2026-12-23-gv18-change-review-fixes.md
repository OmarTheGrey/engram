---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/src/receipt.ts
  - packages/core/src/log/verify.ts
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
  - "make test-one T=packages/core/test/property/rollup.test.ts"
supersedes: none
---

**What.** The review's fix pass. A rollup keeps live every read whose reason names more than its counts. The erasure receipt names rollup files written before the erasure. `POST /explain/{readId}` gains `rolled_up` (rollup, file, sha256) and `memory_explain` a next line. A cut reports its size before compression and the ratio. A cut's file is renamed into place after the commit. The walk keeps a tree for cut roots. Both GV18 properties join `make test-invariants`.

**Why.** Two blocking findings and the review's smaller points.

**Result.** Rebased on post-dogfood at 0a51489c0. Gates and their exit codes are in the pull request. Registered presets untouched.

**Consequence.** `make api` regenerated the contract for the new optional field.
