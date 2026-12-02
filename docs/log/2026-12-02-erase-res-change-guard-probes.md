---
date: 2026-12-02
author: claude-agent
type: change
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/erasure-gaps.test.ts
supersedes: none
---

**What.** Review finding ERASE-RES-2: the review's two probes, on both backends: a team item holding the erased record's ref keeps the record (the ref guard alone), and the plane holding the erased id again at another ref keeps it (the id guard alone).

**Why.** Each guard alone survived mutation; the ref guard is what keeps the purge off another item's bytes.

**Result.** erasure-gaps.test.ts: 32 tests pass (16 per backend).

**Consequence.** The mutation-check entry is superseded.
