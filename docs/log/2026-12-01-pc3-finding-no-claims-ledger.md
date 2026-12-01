---
date: 2026-12-01
author: claude-agent
type: finding
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** Card PC4's claims ledger is not on main, so the new MANIFEST row has no claim in `research/configs/claims.json`.

**Why.** `git show origin/main:research/configs/claims.json` fails on 2026-12-01, with main at #187.

**Result.** The row is in the MANIFEST and the results register only.

**Consequence.** When PC4 lands, its claims for the pilots cite this row at tier shown on scripted models.
