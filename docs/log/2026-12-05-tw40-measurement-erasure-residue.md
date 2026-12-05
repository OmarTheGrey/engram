---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW40
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/h3-erasure-residue-shred.json
  - research/configs/h3-erasure-residue.json
  - research/configs/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json
supersedes: none
---

**What.** The engineering rows `h3-erasure-residue.json` and `h3-erasure-residue-shred.json` rerun after card TW40's migration 9 added the table `consent_opt_outs`.

**Why.** The residue scan searches every table of the log, so a new migration adds one `schema_migrations` row to each person's scan.

**Result.** `searched.log-other` 160 to 180 (shred: 560 to 580) in every run, 20 persons times one row. One more: under SQLite and Mem0, the write-ahead log at offboarding holds one more canary's hash (a duplicate's), 102 to 103 of 160, a page-layout effect of the new table's pages. sha256 `eefdc3eb...` and `c8deecc7...`, commit 3e8bb0bf; the residue row gave the same bytes before and after the rebase onto main. No rule or decision changed.

**Consequence.** The register and the claims ledger read the new sha256.
