---
date: 2026-12-02
author: claude-agent
type: change
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - packages/core/test/unit/plane/erasure-gaps.test.ts
supersedes: none
---

**What.** Review finding ERASE-RES-1: just before every purge's delete the record is read again and deleted only while it is still the refused bytes (the same hash note) and still owed; a version another handle adopted between that check and the delete is written back.

**Why.** An edit the person made after the listing was deleted, though an edited record under the erased id adopts; on two handles the delete could remove the other handle's adopted record.

**Result.** Two tests on SQLite and embedded Postgres: an edit between the listing and the delete survives (denied 1, deferred 1) and the next adoption adopts it; with one handle waiting at its delete while the other adopts the edit, the edit is in the store afterwards and projected active.

**Consequence.** ADR 0010's amendment carries a fix-pass bullet.
