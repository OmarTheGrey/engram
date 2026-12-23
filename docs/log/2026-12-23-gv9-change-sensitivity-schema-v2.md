---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/src/db/migrate.ts
  - packages/core/src/events.ts
  - packages/core/src/policy/options.ts
  - packages/core/test/db/schema-v2.test.ts
  - packages/core/test/unit/schema.test.ts
  - packages/core/test/unit/policy/load-options.test.ts
  - docs/decisions/0002-schema-and-generated-contracts.md
supersedes: none
---

**What.** Card GV9: schema version 2, an item's optional `sensitivity` and `category`; migration 15 adds their columns and index, rewriting no body; the policy's `sensitivity` block, refused naming GV10 and GV11; `make api`; ADR 0002's amendment. No MCP tool (GV11 adds `memory_label`).

**Why.** ADR 0072 decision 10, ADR 0073 decision 30.

**Result.** A version 1 log equal to one recorded before the card verifies OK under that code's signed checkpoint, before and after migration 15, on both backends. Pilot-run code edited: schema.ts, events.ts, read.ts, the other event writers (value unchanged), migration 15. Registered bytes: unlabelled records stay version 1; presets and C3 and C4 text keep their sha256; replays rn1-gatemem-probe, b3-gatemem-plane, b4-mem-inv-probe, x1-h1-gatemem, x1-h1-gatemem-rag, x1-h1-mem-inv, b5-longmemeval-plane, l3-lint-fixture, h3-lint-model-fixture, l9-grounding-fixture, d2-induce-fixture, d3-validate-fixture, d4-drift-fixture, tw-extract-fixture and `make bench BENCH=gatemem` each exit 0, 0 new calls.

**Consequence.** GV10 and GV11 build on it; the residue rows move at merge.
