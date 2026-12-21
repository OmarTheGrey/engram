---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/projection-verify.ts
  - packages/cli/src/log.ts
  - packages/cli/src/tools/local.ts
  - packages/core/test/unit/log/projection-verify.test.ts
supersedes: none
---

**What.** `engram log verify --projection` rebuilds the projection from the events into a temporary SQLite file with `rebuild()`, the one projection rule, and compares it with the stored projection table by table in key order, a page at a time, naming the first differing table, row and column, never a body, content or digest. A stored digest is checked on the log's own handle under its first digest key; a null one is no difference. It reaches MCP through `engram_log_verify` with `projection`.

**Why.** The review's finding 5. A copy, not an in-place rebuild rolled back, so the log can be opened read only; SQLite on both backends, since the rule is backend-free.

**Result.** Its tests find a cleared withhold flag, tampered grant rows, item columns, a read count, a digest, item counts and the item total, on both backends.

**Consequence.** ADR 0038's amendment states the limit it answers.
