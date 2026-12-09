---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/voice-lock-table.ts
  - packages/core/src/db/migrate.ts
  - packages/core/src/side-tables.ts
supersedes: none
---

**What.** The lock lives in a side table, `voice_locks` (migration 12): locked or not, whether the last change was an agent's, and whether the person has seen it. Registered in card TW40's register; swept in the offboarding's report transaction.

**Why.** In the voice item, each lock would be a new voice version, ending the old one and dropping its grants. As a fact of its own (`tone.voice.lock`), an agent's lock under delegated authority would keep the person's source and read as the person's own words, and a notice and its seen mark have no place in an item.

**Result.** Each change is one `gate` event naming no item and no scope; an unchanged state writes nothing.

**Consequence.** Statement counts, the register's tests and the offboarding goldens gain the table (failure entry `migration-twelve-tests`).
