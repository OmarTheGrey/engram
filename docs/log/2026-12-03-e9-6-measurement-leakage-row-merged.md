---
date: 2026-12-03
author: claude-agent
type: measurement
card: E9.6
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: docs/log/2026-12-03-e9-6-measurement-leakage-row-fix-pass.md
---

**What.** The leakage row rerun alone on the branch merged with main, where card E8.7 (#221) had moved it to 3,228 probes (sha256 12cee950). A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** Both cards add HTTP probes, so the merged row counts both.

**Result.** Only the HTTP API's counts moved from main's: probes 1,008 to 1,136 (each probe actor 32 more: this card's 30 route probes and 2 procedural-canary probes), member controls 244 to 274, denied-and-missing comparisons 581 to 683, alike 487 to 589, characterisations unchanged; 3,356 in all, leaks 0, suite passed. sha256 42f221fde079b78f15672842fc56aa7564c491d8006ce82dce3a534ad79a989c, MANIFEST commit 637487c7 (the merge).

**Consequence.** The register, the results page and the claims ledger cite the new bytes.
