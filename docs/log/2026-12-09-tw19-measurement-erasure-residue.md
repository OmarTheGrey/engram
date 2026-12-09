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

**What.** The engineering rows `h3-erasure-residue.json` and `h3-erasure-residue-shred.json` rerun after card TW19's migration 12 added the table `voice_locks`, on the branch rebased onto origin/post-dogfood, last at 61f7d30b (card TW34's migration 11 in).

**Why.** The residue scan searches every table of the log, so a new migration adds one `schema_migrations` row to each person's scan.

**Result.** Against card TW34's rows (6bbe5ef8): `searched.log-other` 220 to 240 (shred: 620 to 640), 20 persons times one row; nothing else moved. sha256 01e90a1b1133f3db44898639bb9f8eabc91545a6a2d105afb512f55d43bed3a8 and b2cb73832391a4f6528e37a0242abc25395767df0a5b8c8dfc361e09a6df8b6b, MANIFEST commit 07ecaf3c (the rebased commit holding them). Before card TW34 merged, the same table under id 11 moved the Mem0 run's write-ahead log too (86 to 89 of 160), the page-layout effect TW34's own migration has since made.

**Consequence.** The register and the claims ledger read the new sha256.
