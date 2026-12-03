---
date: 2026-12-03
author: claude-agent
type: measurement
card: E8.10
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: none
---

**What.** The unregistered proof-of-concept row `research/results/h1-leakage.json` rerun alone on card E8.10's branch merged with main at 2f31bcf6 (cards E8.7 and E9.6 in), with the verification pass's move-out rule on the timeline. A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** Both sides changed the row: main's probes of the findings and procedures routes, this branch's of `scopeDiff`; neither file was right after the merge.

**Result.** Main's 3,356 probes to 3,420: HTTP 1,136 to 1,200 (each probe actor 16 more, the control 274 to 290 and 306 to 322 in all); HTTP comparisons 683 to 687, alike 589 to 593, characterised still only write 47 and checkWrite 47; leaks 0, suite passed. New sha256 d446de33e9c84554bc71b3f200cf71c4bfd78fb602d13ed94ccd2597022a565c, MANIFEST commit 8ab4f987.

**Consequence.** `make results-register`, `make results-page` and `make claims-ledger` rerun.
