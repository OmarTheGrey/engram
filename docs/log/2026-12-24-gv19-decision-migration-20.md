---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
supersedes: none
---

**What.** Migration 20 creates `projection_snapshots` (payload as base64 text) and adds `reach_epoch.gen`, with the sigma re-index as its fill. Registered in `side-tables.ts` as the log's own table.

**Why.** The round's addendum: built as 19, the next free id then; card GV32 took 19 first (#360), so the merge step renumbered it to 20 at its final rebase. Base64 text keeps one column type on both backends, as no table of the log holds bytes.

**Result.** No `schema_version` bump, no event body changed. `research/tests/test_h3_erasure_residue.py`'s migration pin fails on this branch until the merge step regenerates both erasure-residue rows, as expected.

**Consequence.** The merge step moves the pin to 20 and regenerates both rows.
