---
date: 2026-12-02
author: claude-agent
type: change
card: OKP
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/results/h3-erasure-receipt.json
supersedes: none
---

**What.** Reran the two research rows the change reaches, each alone, and the gates, after merging main.

**Why.** The coordinator's instruction after ERASE-RES and E9.14 merged.

**Result.** h3-erasure-residue-shred rerun alone (research/scripts/h3_erasure_residue.py, 12 min 31 s): sha256 d5912b64104a911e19824a7a0566b70afdd501175253c4b945ce7b99d02ee04a, main's; h3-erasure-receipt (research/scripts/erasure_receipt.py): 1c595a12cd9ed8a0984601782932872fc65ae21a117ffba3504aa8ed03f661e4, main's. @engram/core 4,288 passed, 1 skipped, and rebuild.test.ts on Postgres timed out under load, then passed alone; @engram/server 206 and 2 skipped; @engram/cli 1,243 and 1 skipped; @engram/pi-extension 267 and 1 todo; @engram/adapters 838 and 61 skipped; make test-invariants 23; make lint and make lint-docs exit 0; uv run pytest research/tests 1,309 passed, 1 skipped.

**Consequence.** No MANIFEST row moves.
