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
supersedes: docs/log/2026-12-05-tw31-measurement-leakage-row.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on branch tw9-twin-interview, rebased onto main at bdbfecb1 (card TW31 in), so the leak suites probe card TW9's routes and command: `POST /twin/interview` and `POST /twin/interview/answer` (three answers each, of both shapes and a held one) and `engram twin interview` (`--list` and two answers), a reach comparison of the interview and a parity case. A proof of concept on fixtures.

**Why.** The suites hold every route and command to a probe; main's row counted neither.

**Result.** Against main's row (3,749 probes): HTTP 1,433 to 1,465, CLI 872 to 896, TUI 876 to 900, 3,829 probes in all; denied-and-missing comparisons 691 to 695, the four new alike; parity operations 18 to 19 per surface, all the same; leaks 0, suite passed; sha256 a9052950961ed4b3be1d044e710cea8062f051b32ecd405d52f837ef98d4d7a4, MANIFEST commit 768efadd.

**Consequence.** The register and the results page cite the new bytes; the orchestrating session replaces the commit with the squash hash at merge.
