---
date: 2026-12-08
author: claude-orchestrator
type: measurement
card: TW34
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
supersedes: docs/log/2026-12-07-tw11-measurement-erasure-residue.md
---

**What.** The engineering rows `h3-erasure-residue.json` and `h3-erasure-residue-shred.json` rerun on card TW34's branch at 6bbe5ef8, after its migration 11 added the column `act` to `event_attestations`.

**Why.** The residue scan searches every table of the log, so a new migration adds one `schema_migrations` row to each person's scan and moves the SQLite page layout, as card TW11's migration 10 did.

**Result.** `searched.log-other` 200 to 220 (shred: 600 to 620), 20 persons times one row. Under redaction, SQLite's write-ahead log at offboarding holds a few more canaries in the Letta and MCP-memory runs (86 to 89 of 160, the summaries 34 to 36), a page-layout effect; shred moves nothing else. sha256 8ba05a97... and fcd062bc..., MANIFEST commit 6bbe5ef8. `research/results/h1-leakage.json` reran to its recorded sha256. No rule changed.

**Consequence.** The register and the claims ledger read the new sha256.
