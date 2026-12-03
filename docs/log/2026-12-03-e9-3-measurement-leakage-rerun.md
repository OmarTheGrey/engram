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
supersedes: none
---

**What.** The unregistered proof-of-concept row `research/results/h1-leakage.json` (card E8.16) moved: the HTTP suite now probes the four Knowledge routes, `sources` and `conflicts` (listings), `lineage` (the canaries' ref, every canary id and the never-held id as a ref) and `resolveConflict` (every canary id and the never-held id). A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** The suite's coverage check fails a route with neither a probe nor an exemption.

**Result.** HTTP probes 1,008 to 1,144 (each probe actor 34 more), control probes 276 to 310; total probes 3,228 to 3,364, leaks 0, suite passed. A second run gave the same bytes. New sha256 f93e0bc1d34006924a8f79df433b67197963941d07006f719a117ab949fc809a, MANIFEST commit 4fe487da.

**Consequence.** The register, the results page and the claims ledger are regenerated. Cards E9.6 and E8.10 also move this row; the later merge reruns it. The seed holds no contradiction finding, so the conflicts listing finds none (a backlog row).
