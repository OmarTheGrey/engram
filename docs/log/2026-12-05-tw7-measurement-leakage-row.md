---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW7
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
supersedes: docs/log/2026-12-05-tw9-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on branch tw7-keyed-slots after card TW7's review fix pass, rebased onto main at 37f4ab63 (cards TW9 and TW39 in): the suites probe `POST /twin/facts` (a keyed fact into every scope, and one replacing each canary id and the never-held id) and `engram write --facet --key` through the CLI and the TUI, with a parity case for the keyed write. A proof of concept on fixtures.

**Why.** The suites hold every route and command to a probe.

**Result.** Against main's row (3,829 probes): HTTP probes 1,465 to 1,553, CLI 896 to 968, TUI 900 to 972, 4,061 in all; HTTP denied-and-missing comparisons 695 to 746, all 51 new alike; parity operations 19 to 20 on each surface, all the same; leaks 0, suite passed; sha256 `3cb0d7fe...`, MANIFEST commit 8a05c405.

**Consequence.** The register and the results page cite the new bytes.
