---
date: 2026-12-01
author: claude-agent
type: measurement
card: E8.8
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
  - research/configs/leakage.json
supersedes: docs/log/2026-12-01-e8-8-measurement-leakage-row-rerun.md
---

**What.** The leakage row rerun after review fix E8.8-4, which seeds two pending approval requests (gate asks into org) in the suites' canary workspace. A proof of concept on a fixture workspace, never a hypothesis result.

**Why.** The coordinator expected the row to move with the seed.

**Result.** It did not: the row counts probes, leaks, comparisons and parity, and the seed adds no canary, probe or operation, so the bytes are identical, sha256 96b7557848dad72a87d699d62303883f164b2047e75ecae703f79453b5fecaad, the MANIFEST row as it was; suite passed, leaks 0. The new server test asserts the control sees its team's pending request and every probe actor an empty queue.

**Consequence.** No register or page change.
