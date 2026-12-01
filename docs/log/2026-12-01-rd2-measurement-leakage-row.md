---
date: 2026-12-01
author: claude-agent
type: measurement
card: RD2
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: docs/log/2026-11-28-e2-17-measurement-leakage-row.md
---

**What.** The unregistered proof-of-concept row `research/results/h1-leakage.json` (card E8.16) moved: the denied-and-missing comparisons this card closed now answer alike. A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** The suites the row counts now expect explain, the read's counts and the erased id's rule to answer as for an id never held.

**Result.** HTTP: 428 compared, alike 326 to 334, characterised only write 47 and checkWrite 47 (explain 4 and read 4 gone); MCP: 157 compared, alike 153 to 157, none characterised; probes 2,636, leaks 0, suite passed. New sha256 dedc2cc50423f384bfd053839a5a24ca32dd405d72d5afff961fadb11cff7093, MANIFEST commit cb73de1e.

**Consequence.** `make results-register` and `make results-page` rerun.
