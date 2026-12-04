---
date: 2026-12-04
author: claude-agent
type: measurement
card: E8.20
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: docs/log/2026-12-03-e9-3-measurement-leakage-merged.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on this branch (main at 894ac942, card E8.18 in, then at 4d65810b), so the HTTP suite probes the three routes card E8.20 added: the subject export (as the probe and as dana), an offboarding of dana's scope, and the audit statement. A proof of concept on fixtures, never a hypothesis result.

**Why.** Main's row (c7e9a4ed, 3,556 probes) did not count these routes.

**Result.** HTTP probes 1,336 to 1,368 (each of the four probe actors 8 more, the four listing calls in two passes), the member control 324 to 332, 3,588 probes in all, leaks 0, suite passed; sha256 1993bb95b294b73d7eaeeff24750d42b56926d23cdaf2d216b6e3a896833fca8, MANIFEST commit 5c0039c1; rerun alone again after the rebase onto main at 4d65810b (card E8.19 in) and the review's fix pass, the same bytes.

**Consequence.** The register and the results page cite the new bytes; the CLI tools' own leak probe stays outside the row (backlog row).
