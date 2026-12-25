---
date: 2026-12-25
author: claude-orchestrator
type: measurement
card: GV34
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - research/scripts/leakage.py
  - packages/server/test/leakage.test.ts
supersedes: docs/log/2026-12-25-gv10-measurement-leakage.md
---

**What.** h1-leakage rerun by its script after the guard's four audience probes joined the leak suite: one naming dana, who reads every canary, one naming probe actors, one an id no one holds, and one the asker alone. HTTP probes 4,622 to 4,654 for the four probe actors (8 more each) and 1,198 to 1,206 for the others; totals 9,922 to 9,954; leaks 0 on every surface; the suites pass at their own time limits. New sha256 b422c061.

**Why.** The card names a leak-suite probe and this row; it is a proof of concept, not a hypothesis result.

**Result.** No leak; the counts move by the probes added and nothing else.

**Consequence.** The MANIFEST row's hash, the register and the results page carry the new hash; its commit cell still names 9b3fcd0bb, which holds the unchanged script.
