---
date: 2026-12-01
author: claude-agent
type: change
card: PC1
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/configs/results-register.json
  - docs/research/results.md
  - docs/research/results.html
  - make results-register CHECK=1
supersedes: none
---

**What.** The results register's dated intro paragraph and each hypothesis's "needs" now describe the pilots, and the register and the results page are regenerated.

**Why.** Both still scheduled H1's full-size runs for 1 to 8 December 2026 (card PC1, step 7).

**Result.** The intro says no row can decide a hypothesis and that H1's pilot runs from 15 December after the tag; each needs names its pilot card, its order and what it waits on, with no figure typed. `make results-register`, `make results-page` and `make claims-ledger CHECK=1` pass; no MANIFEST row moved.

**Consequence.** Each pilot card rewrites its hypothesis's needs when its row lands.
