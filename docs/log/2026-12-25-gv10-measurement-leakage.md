---
date: 2026-12-25
author: claude-orchestrator
type: measurement
card: GV10
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - research/scripts/leakage.py
  - packages/server/test/leakage.test.ts
supersedes: docs/log/2026-12-24-gv10-measurement-leakage.md
---

**What.** h1-leakage rerun by its script after the second fix pass added the explain-absent probe with a purpose, under every canary id and the never-held one, refused alike (400) under the medium preset. HTTP probes 4,562 to 4,622 for the four probe actors (15 more each) and 1,183 to 1,198 for the others; totals 9,862 to 9,922; leaks 0 on every surface. New sha256 e9e3d449.

**Why.** The card's leak-suite probe per new parameter; the row is a proof of concept, not a hypothesis result.

**Result.** No leak; the counts move by the probes added and nothing else.

**Consequence.** The MANIFEST row's hash, the register and the results page carry the new hash; its commit cell still names 2e3aa68fe, which holds the unchanged script.
