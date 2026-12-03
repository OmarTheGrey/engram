---
date: 2026-12-03
author: claude-agent
type: measurement
card: E8.10
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: none
---

**What.** The unregistered proof-of-concept row `research/results/h1-leakage.json` (card E8.16) moved: the HTTP suite now probes `scopeDiff` (four scopes, from seq -1 and by default) and compares its refusal for team:x with team:nobody. A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** The suite's coverage check fails a route with neither a probe nor an exemption.

**Result.** HTTP probes 944 to 1,008 (each probe actor 16 more), control probes 260 to 276; HTTP comparisons 530 to 534, alike 436 to 440, characterised still only write 47 and checkWrite 47; total probes 3,164 to 3,228, leaks 0, suite passed. New sha256 51787ffea373f376f9a0b0dfba95d6c935595c623dc64c5f87700120898885fd, MANIFEST commit 51416976.

**Consequence.** `make results-register`, `make results-page` and `make claims-ledger` rerun.
