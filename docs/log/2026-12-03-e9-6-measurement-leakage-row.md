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
supersedes: docs/log/2026-12-01-e2-20-measurement-leakage-row.md
---

**What.** The leakage row rerun with this card's probes of its three routes (procedures, checkProcedure, admitProcedure). A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** E8.16's suite fails on a route with neither a probe nor an exemption, and the row counts the probes, so it moves with every route added.

**Result.** Only the HTTP API's counts moved: probes 944 to 1,064 (each probe actor 228 to 258, the former member 260 to 290), member controls 228 to 258, denied-and-missing comparisons 530 to 632, alike 436 to 538, characterisations unchanged; 3,164 to 3,284 probes in all, leaks 0, suite passed. The same bytes on two runs: sha256 96d6301654b109c8b9486a782d6c5a8ffa084c2e1d5f0977e575850ee4622323, MANIFEST commit b88dcba3.

**Consequence.** The register and the results page cite the new bytes.
