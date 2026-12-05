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
supersedes: docs/log/2026-12-05-tw21-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on branch tw6-twin-profile, rebased onto main at 33fc3a3c (cards TW3, TW4 and TW21 in), after card TW6's review fix pass, so the leak suites probe card TW6's route and command: `POST /twin/profile` and `engram twin profile`, each for dana's, fred's, the actor's own and an unheld person scope, a grantee's parity case and a reach comparison. A proof of concept on fixtures.

**Why.** The suites hold every route and command to a probe; main's row counted neither.

**Result.** Against main's row (3,644 probes): HTTP 1,392 to 1,424, CLI 840 to 872, TUI 844 to 876, 3,740 probes in all; denied-and-missing comparisons 687 to 691, the four new alike; parity operations 17 to 18 per surface, all the same; leaks 0, suite passed; sha256 850d0aebedc87d9534f52ba9b54910959b2535cb14dd7a5449660bec5462df9b, MANIFEST commit 7c9d39e5.

**Consequence.** The register and the results page cite the new bytes.
