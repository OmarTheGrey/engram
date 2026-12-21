---
date: 2026-12-21
author: claude-orchestrator
type: change
card: GV3
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/src/items.ts
  - packages/core/src/projection-seam.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/log/projection-verify.ts
  - packages/core/test/unit/plane/indexed-projection.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/unit/plane/second-look.test.ts
supersedes: docs/log/2026-12-14-gv3-change-indexed-projection.md
---

**What.** Card GV3 (migration 14, altering `items`; the indexed reach, counts, head and digest lookup), and its review closed: 1, the second look and an oracle running the base's read; 2, every statement planned as an index seek, listed and tested on both backends; 3, missing digests filled under the lock; 4, the residue digest needle, rows at migration 14; 5, `engram log verify --projection` and its MCP tool; 6, UTF-8 in `reproduce.py`, the digest comment, mutant I2; 7, a decision entry. Speed: bodies for hits and candidates only, id lists and read counts one parameter.

**Why.** The review's seven findings, three blocking.

**Result.** Decisions byte for byte the base's; presets unchanged. Pilot-run code edited: read.ts, write.ts, retention.ts, events.ts, items.ts, evaluate.ts, migration 14. Registered bytes: replays and bench zero new calls; test-repro moved the erasure-residue rows and the mutation audit row (measurement entries).

**Consequence.** GV4 to GV6 build on them.