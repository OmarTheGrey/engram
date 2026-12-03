---
date: 2026-12-03
author: claude-agent
type: decision
card: FLAKE
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/replay/rebuild.test.ts
  - packages/core/test/db/backends.ts
  - packages/core/test/db/backends.test.ts
supersedes: none
---

**What.** The replay properties open and migrate one log per backend and empty it before each run (`logEmptier`), instead of a new database per run.

**Why.** Per-run DDL was 88% of the Postgres time. A raised timeout leaves that cost to grow with load, fewer runs weaken the property, and a rolled-back transaction per run turns appendEvent's commits into savepoints, another code path.

**Result.** Unchanged: seeds (`seedFor(NAME)`: 2610395405 for rebuild), arbitraries, comparisons, and run counts, 500 on SQLite and 100 on Postgres (`backend.runs(500)`), the same 2,312 and 419 events. Added: each run asserts it starts empty (no item, events numbered from 0). `logEmptier` reads the tables from the catalogue, children before parents; its test compares a used, emptied log with a fresh one on both backends and fails when the order is reversed or the emptier does nothing (mutations checked).

**Consequence.** None beyond the fix.
