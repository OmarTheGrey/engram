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
supersedes: docs/log/2026-12-05-tw40-measurement-erasure-residue.md
---

**What.** Both residue rows rerun on the fix pass's code (328ea7c8, main at 01f70437); the earlier entry corrected (F5).

**Why.** The earlier entry said only that Mem0's extra canary was a duplicate's hash.

**Result.** `searched.log-other` 160 to 180 (shred 560 to 580) in every run: migration 9's row. Shred: nothing else; sha256 c8deecc7..., the earlier bytes. Redaction, sha256 d7ce3c0f...: SQLite and Mem0's write-ahead log at offboarding 102 to 103 of 160. The review found it is person 2's slot 6, a duplicate found as text and as hash; without migration 9 main's 102 comes back, without the offboarding's DELETE it stays 103: a page-layout effect of the new table. New in the fix pass, SQLite and files: 102 to 103 at offboarding, 88 to 90 before; not isolated per canary, read as the same layout effect. No rule changed.

**Consequence.** The register reads the new sha256.
