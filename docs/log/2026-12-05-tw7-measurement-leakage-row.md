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
supersedes: docs/log/2026-12-05-tw31-measurement-leakage-row.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on branch tw7-keyed-slots over main at bdbfecb1, so the suites probe card TW7's `POST /twin/facts` (a keyed fact into every scope, and one replacing each canary id and the never-held id) and `engram write --facet --key` (the same through the CLI and the TUI), with a parity case for the keyed write. A proof of concept on fixtures, never a hypothesis result.

**Why.** The suites hold every route and command to a probe.

**Result.** HTTP probes 1,433 to 1,521, CLI 872 to 944, TUI 876 to 948, 3,749 to 3,981 in all; HTTP denied-and-missing comparisons 691 to 742, all 51 new alike; parity operations 18 to 19 on each surface, all the same; leaks 0, suite passed; sha256 `c1b196e7...`, MANIFEST commit 42c23ee2; the same bytes after the rebase onto main at 5316921f (card TW48 in).

**Consequence.** The register and the results page cite the new bytes.
