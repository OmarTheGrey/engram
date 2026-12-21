---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** Migration 14 adds eight columns to the existing `items` table (scope, owner, class, valid_from, valid_to, ttl_expires, content_digest, retired_by) and three indexes on it, beside four new side tables. This goes beyond ADR 0038's side-table pattern, which adds tables and leaves existing ones alone.

**Why.** The reach must be an index seek on the items themselves: a separate table keyed by item id would need a join back to `items` for every reached row, and the plan test requires every statement to seek. They copy each body's fields, written by `project` in the append's transaction and recomputed by `rebuild()`; no event body, item or explanation changes and `schema_version` stays, so AGENTS.md rule 5's schema change does not arise. Recorded by the orchestrating session (the lead's delegation of 2026-12-03).

**Result.** The review's finding 7 closed by this record and the change entry.

**Consequence.** `engram log verify --projection` checks the columns too.
