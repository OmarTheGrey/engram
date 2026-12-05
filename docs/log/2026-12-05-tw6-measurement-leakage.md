---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW6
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
supersedes: docs/log/2026-12-04-e8-20-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on branch tw6-twin-profile, so the leak suites probe card TW6's route and command: `POST /twin/profile` and `engram twin profile`, each for dana's, fred's, the actor's own and an unheld person scope, and the parity case of a grantee's profile. A proof of concept on fixtures, never a hypothesis result.

**Why.** The suites hold every route and command to a probe; the row counted neither.

**Result.** HTTP probes 1,368 to 1,400, CLI 824 to 856, TUI 828 to 860 (each probe actor 8 more), the member control 8 more per surface, 3,684 probes in all; denied-and-missing comparisons 687 to 691, all four new alike; parity operations 17 to 18 per surface, all the same; leaks 0, suite passed; sha256 d97578230820ca80b20644a7740db89c120a89656bad43ba3ff767cee53d101e.

**Consequence.** The register and the results page cite the new bytes.
