---
date: 2026-12-03
author: claude-agent
type: measurement
card: E8.7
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

**What.** The unregistered proof-of-concept row `research/results/h1-leakage.json` (card E8.16) moved: the HTTP suite now probes the two findings routes, `findings` (a listing) and `resolveFinding` (every canary id and the never-held id), and compares a resolve under each hidden id with one under the never-held id. A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** The suite's coverage check fails a route with neither a probe nor an exemption.

**Result.** HTTP probes 944 to 1,008 (each probe actor 16 more), control probes 260 to 276; HTTP comparisons 530 to 581, alike 436 to 487, characterised still only write 47 and checkWrite 47; total probes 3,164 to 3,228, leaks 0, suite passed. New sha256 12cee950d4b59ed28b87281bd15571fadb11e4bab9460018c9bd9e5b2c95f577, MANIFEST commit 45d2727c.

**Consequence.** `make results-register` and `make results-page` rerun; the seed holds no lint event, so the findings listing finds none (a finding entry).
