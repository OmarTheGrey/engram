---
date: 2026-12-07
author: claude-orchestrator
type: measurement
card: TW11
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-gate-mutation-audit.json
  - research/results/h1-leakage.json
  - research/results/h3-erasure-residue.json
  - research/results/h3-erasure-residue-shred.json
  - research/results/h3-erasure-receipt.json
  - research/results/MANIFEST.md
  - research/configs/gate-mutation-audit.json
  - research/configs/leakage.json
  - research/configs/h3-erasure-residue.json
  - research/configs/h3-erasure-residue-shred.json
  - research/configs/erasure-receipt.json
  - "uv run python research/scripts/gate_mutation_audit.py --config research/configs/gate-mutation-audit.json --out research/results/h1-gate-mutation-audit.json"
supersedes: none
---

**What.** Five rows rerun by their scripts on card TW11's fix-pass tree (a01d7eb7, over main at a558a420): `h1-gate-mutation-audit`, `h1-leakage`, `h3-erasure-residue`, `h3-erasure-residue-shred` and `h3-erasure-receipt`.

**Why.** The fix pass touched the read path, the acts by id and the receipt's byte scan, which these rows reach.

**Result.** Every file is byte for byte its MANIFEST cell: 1dca01a6..., 151643755..., 847f7fad..., 3d965465... and 1c595a12.... The audit kills 35 of 37 mutants, with two survivors, `I1-status-ignored` (by design) and `I1H-store-delete-skipped`. No cell, register value or page moves.

**Consequence.** The earlier TW11 measurement entries stand.
