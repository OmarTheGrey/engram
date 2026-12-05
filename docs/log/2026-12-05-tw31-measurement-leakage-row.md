---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW31
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: docs/log/2026-12-05-tw6-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on branch tw31-portability-classes, so the HTTP suite probes `POST /export` without and with card TW31's `portable` and `explain`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The suite holds every route to a probe, and the export route gained an argument whose answer leaves rows out.

**Result.** HTTP probes 1,424 to 1,433 (non-member, expired and partial grantee 2 more each, the former member 3), the controls 378 to 381, 3,749 probes in all after cards TW21's and TW6's 3,740, leaks 0, suite passed; sha256 `01343083...`, MANIFEST commit 0922c863 (the review fix pass, on main at 5d8e69e8). Earlier runs on this branch gave the same deltas over each main they ran on.

**Consequence.** The register, the results page and the claims ledger cite the new bytes.
