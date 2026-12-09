---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW34
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/h3-erasure-residue.json
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: none
---

**What.** After `origin/post-dogfood` (cards TW14 to TW43) was merged into the branch and the fix pass applied, `h1-leakage.json` and both erasure-residue rows were rerun by their scripts.

**Why.** The leakage row probes every route, and the merge brought routes card TW34 never saw (the owner's record, the ask queue); the fix pass changed what `POST /events/attestations` and `POST /twin/disclosures` answer. The residue rows scan every table, which migration 11 changes.

**Result.** All three reproduced their recorded sha256: `h1-leakage.json` 7d0ad0e2..., `h3-erasure-residue.json` 8ba05a97..., `h3-erasure-residue-shred.json` fcd062bc.... No file moved, so no `measurement` entry is due. The leakage row counts probes and leaks, not the fields an answer holds, so a field shown to more viewers moves no byte.

**Consequence.** The register and results page are unchanged; `make results-register CHECK=1` and `make results-page CHECK=1` confirm it.
