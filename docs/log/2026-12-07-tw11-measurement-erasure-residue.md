---
date: 2026-12-07
author: claude-orchestrator
type: measurement
card: TW11
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/h3-erasure-residue-shred.json
  - research/configs/h3-erasure-residue.json
  - research/configs/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-12-05-tw40-measurement-erasure-residue-fix-pass.md
---

**What.** The engineering rows `h3-erasure-residue.json` and `h3-erasure-residue-shred.json` rerun after card TW11's migration 10 added the table `withholds`.

**Why.** The residue scan searches every table of the log, so a new migration adds one `schema_migrations` row to each person's scan, and the new table's pages move the SQLite layout.

**Result.** `searched.log-other` 180 to 200 (shred: 580 to 600), 20 persons times one row. Under redaction, SQLite's write-ahead log at offboarding holds more canaries in the Letta and MCP-memory runs (92 to 96 of 160, the summaries 32 to 34), a page-layout effect; shred moves nothing else. sha256 847f7fad... and 3d965465..., commit e23a1dc9; each gave the same bytes before and after the rebase over cards TW12, TW8 and TW13. No rule changed.

**Consequence.** The register and the claims ledger read the new sha256.
