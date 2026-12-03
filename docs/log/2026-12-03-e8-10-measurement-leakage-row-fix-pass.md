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
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: none
---

**What.** The unregistered proof-of-concept row `research/results/h1-leakage.json` rerun alone after card E8.10's review fix pass, into a scratch file. A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** The fix pass changed what `POST /diff` reports of each side, which the HTTP suite probes.

**Result.** Byte for byte the committed file: sha256 51787ffea373f376f9a0b0dfba95d6c935595c623dc64c5f87700120898885fd, 3,228 probes, 0 leaks, suite passed. The probes count calls and canaries, not the sides' seq and time, so the row does not move.

**Consequence.** The MANIFEST row stands; cards E8.7 and E9.6 move the row when they merge, and the last merge reruns it.
