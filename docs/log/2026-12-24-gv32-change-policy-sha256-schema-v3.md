---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV32
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/src/events.ts
  - packages/core/src/db/migrate.ts
  - packages/core/src/side-tables.ts
  - packages/core/test/db/schema-v3.test.ts
  - packages/core/test/db/schema-v2-log.golden.json
  - packages/core/test/unit/schema.test.ts
  - docs/decisions/0002-schema-and-generated-contracts.md
  - docs/tasks/GV32b.md
supersedes: none
---

**What.** Card GV32's pull request 1, the schema change alone: schema version 3, an event's optional `policy_sha256`, raised to 3 by `appendEvent`; migration 19 creates `governance_heads`, rewriting no body; `make api`; ADR 0002's amendment. No behaviour, so no MCP tool: card GV32b adds `memory_policy_history`.

**Why.** ADR 0073 decision 17; AGENTS.md rule 5.

**Result.** A version 2 log equal to one recorded at 2cde45918 verifies OK under that code's signed checkpoint before and after migration 19, on both backends. Pilot-run code edited: `schema.ts`, `events.ts`, migration 19. Registered bytes: events without the field keep their versions; nothing writes it; the 19 `RUNNER_FIXTURES` replays and `make bench BENCH=gatemem` each exit 0 with 0 new calls. Only the two erasure-residue rows can move (nothing else in research/ reads the migration count), regenerated at merge; no full `make test-repro`.

**Consequence.** Card GV32b builds the behaviour; the residue rows and their pin move at merge.
