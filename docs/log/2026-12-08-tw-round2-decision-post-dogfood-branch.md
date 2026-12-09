---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW-ROUND2
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - "git log --oneline 499be982..b93ae262"
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The branch `post-dogfood` was made from main at `499be982` and pushed; every pull request of the round targets it, and main stays at `499be982`.

**Why.** The lead's words of 2026-12-08: "make a new branch called post-dogfood and merge in shady's PRs after revieiwing them and then do round 2 tasks in that branch to keep main clean on the last commit for dogfooding, we w ill merge in this branch to main later".

**Result.** The team member's pull requests #284, #286, #287, #288 and #289 were retargeted to `post-dogfood`; the round's MANIFEST commit cells name `post-dogfood` commits.

**Consequence.** `post-dogfood` merges into main by fast-forward or a merge commit, never by squash: the MANIFEST ancestry test checks that each commit cell is an ancestor of HEAD, and a squash would break every cell written on the branch.
