---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV32
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/src/plane/write.ts
  - packages/server/src/disclosure.ts
  - packages/core/test/unit/schema.test.ts
  - packages/core/test/db/schema-v2-log.golden.json
  - docs/decisions/consistency.md
  - docs/glossary.md
  - docs/tasks/GV32b.md
supersedes: none
---

**What.** The final review's open points. A probe's `Plane.write` of an item at `schema_version` 3 under testPolicy was allowed and stored item and event at 3 with no `policy_sha256`; ADR 0002's row in consistency.md and the glossary's "version split" overstate the rule (reword to "no record above the version a caller gave or the lowest that holds it", or GV32b clamps to `itemVersion`). `disclosure.ts` (199 to 204, 269, 288) still caps versions at 2. No committed test compares zod with the JSON Schema over the version matrix.

**Why.** Facts checked: the golden equals a log the code at 2cde45918 writes; zod and ajv agreed on all 160 matrix cases; `make bench BENCH=gatemem` (24 from cassettes, sha256 9f24b09c...) and x1-h1-gatemem (56) made 0 new calls.

**Result.** The test-repro sentence and the failure entry's counts are fixed.

**Consequence.** GV32b takes the rest, with a demonstration, a receipt example and the timeline (docs/tasks/GV32b.md).
