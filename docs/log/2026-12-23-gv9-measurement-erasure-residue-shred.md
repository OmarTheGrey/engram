---
date: 2026-12-23
author: claude-orchestrator
type: measurement
card: GV9
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue-shred.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: docs/log/2026-12-23-gv5-measurement-erasure-residue-shred.md
---

**What.** The shred row rerun alone at merge, after the redaction row, on GV9 rebased over GV5 (df6a5bed0), its migration 17 included; the pin at 17.

**Why.** Migration 17 adds 20 migration rows per run.

**Result.** Every run: `searched.log-other` 720 to 740, and nothing else moved: no residue count in any tier, live or byte, on either backend or store. The synthetic workload writes no labelled item, so the label's erasure is not exercised here; its tests are in `packages/core/test/db/schema-v2.test.ts` and `packages/core/test/unit/receipt.test.ts`. sha256 86f0007a....

**Consequence.** The two rows moved together, as the pin's test requires.