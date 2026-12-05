---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW9
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - packages/cli/test/parity.test.ts
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: docs/log/2026-12-05-tw6-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on branch tw9-twin-interview (main at 5d8e69e8 plus card TW9), so the leak suites probe card TW9's routes and command: `POST /twin/interview` and `POST /twin/interview/answer` (three answers each, of both shapes and a held one) and `engram twin interview` (`--list` and two answers), a reach comparison of the interview and a parity case. A proof of concept on fixtures.

**Why.** The suites hold every route and command to a probe; main's row counted neither.

**Result.** Against main's row (3,740 probes): HTTP 1,424 to 1,456, CLI 872 to 896, TUI 876 to 900, 3,820 probes in all; denied-and-missing comparisons 691 to 695, the four new alike; parity operations 18 to 19 per surface, all the same; leaks 0, suite passed; sha256 91dd13d21b148ab2a8408d176cf3b98c365e104bb7d5c61a4f1e78a1089add53, MANIFEST commit 220b0fb6.

**Consequence.** The register and the results page cite the new bytes.
