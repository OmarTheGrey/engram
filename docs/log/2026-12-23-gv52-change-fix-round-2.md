---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/log/cut.ts
  - packages/core/src/log/segment.ts
  - packages/cli/src/tools/local.ts
  - packages/core/test/unit/plane/guard-candidates.test.ts
  - packages/core/test/unit/log/segment-label.test.ts
supersedes: none
---

**What.** The second review's fix round. Blocking: a guard proposal answered by one item at most, its exact spelling first (read.ts `rankOf`). Smaller: the segment verifier strips the label's envelope only where the entry's sealed list names it; the label padded in UTF-8 bytes (`padLabel`); guard.ts, disclosure.ts, the contract and the MCP tool worded by the spelling rule; the cuts folder message; five document corrections.

**Why.** The second independent reviews.

**Result.** Tests first (ea8bbcbb6), each failing, then the fix. Pilot-run code edited: read.ts (the guard-over-candidates branch only, which no registered config reaches), cut.ts and segment.ts (segments only). Each exit 0: make test-invariants, lint, lint-docs, api-check, cmp, the targeted tests on both backends, the 19 replays and the GateMem bench (zero new calls, predictions 9f24b09c).

**Consequence.** `make api` regenerated sdk/openapi.json and packages/ui/src/api for the contract's wording; `make skill` left tools.md unchanged (it gives the tool's summary, not the parameter's wording).
