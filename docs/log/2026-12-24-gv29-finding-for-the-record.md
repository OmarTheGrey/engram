---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV29
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/results-register.json
  - research/tests/test_prereg.py
  - docs/roadmap.md
  - docs/research/preregistration.md
supersedes: none
---

**What.** Three gaps outside this card's paths. The results register's row for `research/results/h2-perf-budget.json` has no `prereg` heading; it could name P9. A `gv-` results file (cards GV6 and GV23) matches no hypothesis's results glob, so its first MANIFEST row fails `test_every_manifest_result_maps_to_exactly_one_hypothesis` until the map is amended. The roadmap's GV29 row still reads "three arms, and H3 and H5 leaving the pilots", which the card's amendment of 2026-12-13 withdrew. E9 registers T7 at five runs with no bootstrap, while card GV2's harness takes ten with a hierarchical bootstrap.

**Why.** Found while mapping each Govern result to a section.

**Result.** None changed here; P9 states the E9 difference.

**Consequence.** Card GV30 (the record) takes the register and roadmap rows; the card that first commits a `gv-` row amends the map.
