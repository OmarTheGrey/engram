---
date: 2026-12-01
author: claude-agent
type: finding
card: PC1
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_prereg.py
  - docs/tasks/PC5.md
supersedes: none
---

**What.** Cards PC5 to PC9 name their results `research/results/pilot-h1.json` to `pilot-h5.json`, which no hypothesis's Results glob matches.

**Why.** `test_every_manifest_result_maps_to_exactly_one_hypothesis` requires each MANIFEST file to match exactly one of `research/results/h1-*` to `h5-*`.

**Result.** A MANIFEST row for `pilot-h1.json` would fail the test; card PC3 met the same rule and filed its design as `h1-pilot-design.json`.

**Consequence.** The pilot cards name their files under their hypothesis's prefix (for example `h1-pilot.json`); the pre-registration names no pilot results file.
