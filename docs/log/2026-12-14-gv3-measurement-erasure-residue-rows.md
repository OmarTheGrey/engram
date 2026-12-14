---
date: 2026-12-14
author: claude-orchestrator
type: measurement
card: GV3
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
supersedes: none
---

**What.** `make test-repro` found the two erasure-residue rows moved, and each was rerun by its script (`h3_erasure_residue.py`) and its MANIFEST hash updated. What moved: the rows searched per tier (the projection tier now holds the four side tables, and `schema_migrations` one more row), and the SQLite byte tiers, the database file's free pages and its write-ahead log, where a canary's bytes are found or not. The live tiers (projection, events, explanations, store records) and every Postgres outcome but the searched counts are unchanged.

**Why.** Migration 14 writes more rows per append, so SQLite reuses free pages differently; a byte tier counts what an engine happens to keep, which the claims ledger words as counted, not erased.

**Result.** No erasure decision moved; residue in the live tiers is as before. SQLite and files, database file residue of countable canaries: 127 before the adoption (142 before) and 126 after it (66).

**Consequence.** The register and the page regenerated.
