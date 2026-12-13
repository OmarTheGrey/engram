---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/cli/package.json
  - docs/tasks/GV38.md
supersedes: none
---

**What.** A single executable of the CLI cannot carry the Postgres backend as the code stands.

**Why.** ADR 0073 decision 17 asked for the CLI published or built as one executable.

**Result.** The Postgres worker is loaded by its `.ts` path through Node's type stripping, and the header of `packages/core/src/db/postgres.ts` says a build shipped elsewhere needs a compiled worker. The CLI's own `bin` is a `.ts` file and the package is private (`packages/cli/package.json`). Card GV38 builds an executable that supports SQLite and says so; a Postgres deployment uses the repository or a published package with a compiled worker, which the card records.

**Consequence.** The ten-minute install is stated for SQLite.
