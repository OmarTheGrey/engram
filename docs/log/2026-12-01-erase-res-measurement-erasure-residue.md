---
date: 2026-12-01
author: claude-agent
type: measurement
card: ERASE-RES
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/configs/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json
supersedes: docs/log/2026-12-01-e2-16-measurement-h3-erasure-residue.md
---

**What.** Card X19's residue row (MANIFEST, `h3-erasure-residue.json`, redaction) rerun with each person scope adopted once after the offboardings.

**Why.** Adoption now deletes a record an erasure left under an erased id; the row measures the state after the person's next read.

**Result.** sha256 `aa620ac7...` to `58327464...` (commit `5dbb54d0`), 20 minutes. In every run the live tiers hold one exposed canary, the record whose store refuses the delete (two before: the moved record is gone); 22 records listed, 22 refused, 21 left (20 at a ref a team item holds). Mem0's files (139 of 160) and Letta's git objects (160) still hold the text, unsealed under redaction. SQLite's byte tiers fell (files, database file text 135 to 45): the adoption's writes reuse free pages, so this is not the purge's doing and not a guarantee. An engineering check, not a hypothesis result.

**Consequence.** Register and results page regenerated.
