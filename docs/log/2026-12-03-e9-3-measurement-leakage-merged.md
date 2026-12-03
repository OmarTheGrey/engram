---
date: 2026-12-03
author: claude-agent
type: measurement
card: E9.3
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: docs/log/2026-12-03-e9-3-measurement-leakage-rerun.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on the tree with main at dd9890cc merged (cards E9.6 and E8.10 in), so the HTTP suite probes the four Knowledge routes beside the procedures and diff routes. A proof of concept on fixtures, never a hypothesis result.

**Why.** Main's row (d446de33, 3,420 probes) did not count this card's routes, and the earlier rerun on this branch predates the merge.

**Result.** HTTP probes 1,200 to 1,336 (each probe actor 34 more), control probes 322 to 356; total probes 3,420 to 3,556, leaks 0. A second run gave the same bytes. New sha256 9ed2ecef0c7518c31bcb02fe3f7e3ea784a43ecfc161f26e43149e89dfee392c, MANIFEST commit 2094c96b (the merge).

**Consequence.** The register, the results page and the claims ledger are regenerated.
