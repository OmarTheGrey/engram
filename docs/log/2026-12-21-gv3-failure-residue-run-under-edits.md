---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/h3_erasure_residue.py
  - packages/core/src/db/values.ts
supersedes: none
---

**What.** The first regeneration of the erasure-residue rows in this pass failed after 23 minutes: its Postgres run stopped on "cannot extract elements from a scalar" in the read counts' upsert. The script starts a fresh Node process per backend and store, and the code had been edited while it ran: the one-parameter id list was bound as jsonb, which the Postgres driver encodes again as a JSON string.

**Why.** A results script was run while the code it measures was still changing, and the first form of the Postgres list was wrong.

**Result.** The list is bound as text and cast in SQL (`db/values.ts`); the run was stopped and both rows regenerated once the code was committed (measurement entry). The redaction row's file was left as the base committed it.

**Consequence.** Rows are regenerated only on committed code.