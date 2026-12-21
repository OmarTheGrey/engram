---
date: 2026-12-21
author: claude-orchestrator
type: measurement
card: TW18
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
supersedes: docs/log/2026-12-09-tw19-measurement-erasure-residue.md
---

**What.** Both erasure-residue rows rerun on post-dogfood at f0ee4bfb3, each alone, after card TW18's migration 13 (#312, `991dfe726`).

**Why.** The rows no longer reproduced: the new migration adds a `schema_migrations` row to every person scan.

**Result.** `searched.log-other` 240 to 260 (shred: 640 to 660) in all eight runs, and `outcomes_sha256` with it. Under redaction the four SQLite runs' file and write-ahead-log tiers moved too: files, file at offboarding 142 to 145 of 160; Letta, log at offboarding 112 to 104; MCP memory, log 96 to 91; Mem0, log at offboarding 103 to 105. No live tier and no Postgres value moved; shred moved nothing else. sha256 85cfb1b2... and 28b2580d....

**Consequence.** The register, claims ledger and results page read the new sha256; the pin test of the same day guards the next migration.
