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
supersedes: docs/log/2026-12-05-tw4-measurement-leakage-row.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on branch tw31-portability-classes, so the HTTP suite probes `POST /export` with and without card TW31's `portable`. A proof of concept on fixtures, never a hypothesis result.

**Why.** The suite holds every route to a probe, and the export route gained an argument whose answer leaves rows out.

**Result.** HTTP probes 1,392 to 1,401 (non-member, expired and partial grantee 2 more each, the former member 3), the controls 370 to 373, 3,621 probes in all, leaks 0, suite passed; sha256 `8fd4ee23...`, MANIFEST commit 36056a58; a second run, after the rebase onto main at 33fc3a3c, gave the same bytes.

**Consequence.** The register, the results page and the claims ledger cite the new bytes.
