---
date: 2026-12-26
author: claude-orchestrator
type: measurement
card: GV55
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-crosswalk.json
  - research/configs/crosswalk.json
  - research/results/MANIFEST.md
  - docs/compliance/README.md
  - "uv run python research/scripts/crosswalk.py --config research/configs/crosswalk.json --out research/results/h1-crosswalk.json --table docs/compliance/README.md"
supersedes: docs/log/2026-12-24-gv6-measurement-crosswalk-c44.md
---

**What.** MANIFEST row `research/results/h1-crosswalk.json` rerun for card GV55. Claim C44's limits and one test title said the Postgres transport reads `Date.now`, three times in the worker and twice in the client. The client now measures its deadline on the monotonic `performance.now`, so the words were no longer true.

**Why.** A system clock set forward during a wait with a late wake closed a healthy handle (docs/log/2026-12-26-gv55-change-review-fixes.md).

**Result.** A support artefact. 55 claims, 52 evidenced by 134 tests in 40 files, 3 not evidenced, 37 obligations, as before; only C44's limits and test title changed, and they name no count now. sha256 `cfe64e2d...`; the register, ledger and page rewritten.

**Consequence.** Card GV21 changes the same words at its rebase: this row is rerun there, never merged by hand.
