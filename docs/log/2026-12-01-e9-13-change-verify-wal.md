---
date: 2026-12-01
author: claude-agent
type: change
card: E9.13
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/bench/src/residue/check.ts
  - packages/bench/src/residue/backend.ts
  - packages/bench/test/residue/check.test.ts
  - research/configs/h3-erasure-residue-shred.json
supersedes: none
---

**What.** The verification's V-4: under shred the check searches each wrapped key as two halves, a person counted when either is found, and runs Postgres with wal_level minimal, so neither a WAL page header splitting a key nor a timed WAL record changes the count; V-5: the shred config's SQLite limit corrected.

**Why.** The shred row did not regenerate to its committed bytes: Postgres with Letta found 18, then 19, wrapped keys in its WAL.

**Result.** A test splits a key at seven places with a 24-byte header: the halves find it each time, the whole key never; its mutant is killed.

**Consequence.** The row is regenerated three times (the measurement entry).
