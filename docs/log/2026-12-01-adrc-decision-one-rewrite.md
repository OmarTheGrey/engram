---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
  - docs/decisions/0010-retention-retires.md
  - packages/core/src/db/migrate.ts
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0038 gains an amendment (AM7) naming ADR 0010's "The redaction is the one rewrite of the append-only log": both hold, read as the one rewrite once the plane runs.

**Why.** Pair E8: ADR 0038 decision 6 names migrations that rewrote bodies in place, and migration 4 (schema version 1) did, so ADR 0010's sentence read literally is false.

**Result.** A body-rewriting migration predates the chain on every log and was a schema change under rule 5, never a run-time operation.

**Consequence.** Nothing new is decided.
