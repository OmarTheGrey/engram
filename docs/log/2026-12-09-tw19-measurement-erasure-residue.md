---
date: 2026-12-09
author: claude-orchestrator
type: measurement
card: TW19
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/configs/h3-erasure-residue-shred.json
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: none
---

**What.** The engineering rows `h3-erasure-residue.json` and `h3-erasure-residue-shred.json` rerun after card TW19's migration (id 12) added the table `voice_locks`, on the branch rebased onto origin/post-dogfood at 05a54976.

**Why.** The residue scan searches every table of the log, so a new migration adds one `schema_migrations` row to each person's scan, and the new table's pages move the SQLite layout, as migration 10 did.

**Result.** `searched.log-other` 200 to 220 (shred: 600 to 620), 20 persons times one row. Under redaction, SQLite's write-ahead log at offboarding holds more canaries in the Mem0 run only (86 to 89 of 160, its summaries 34 to 36), a page-layout effect; shred moves nothing else. sha256 8ba05a9733f1ffec8ca1c588b3ac48d33099118fba54941fe6d91d4fb87239f2 and fcd062bcab9c5304cdc7856ddc892ba5280a1639b61248a5ae70cbe30c879e4b; MANIFEST commit 4d46a3b6; the first run, with the table under id 11 and before the rebase, gave the same bytes.

**Consequence.** Card TW34's migration 11 moves these rows again when it merges; regenerate by the script then.
