---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC5.md
  - docs/tasks/PC9.md
  - research/tests/test_prereg.py
supersedes: docs/log/2026-12-01-pc1-finding-pilot-results-names.md
---

**What.** Cards PC5 to PC9 name their results files under their hypothesis's prefix, `research/results/h1-pilot.json` to `h5-pilot.json`, in place of `pilot-h1.json` to `pilot-h5.json`.

**Why.** Review note N7 and card PC1's finding: no hypothesis's Results glob matches `pilot-hN.json`, so its MANIFEST row would fail `test_prereg.py`.

**Result.** Ten mentions renamed, two per card; the pre-registration says a pilot's file sits under its hypothesis's prefix.

**Consequence.** None for configs: `research/configs/pilot-hN.json` keep their names.
