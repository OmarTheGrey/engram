---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The two MANIFEST rows slice GV59d1 regenerated (gv-rls-baseline.json and gv-ablations.json) now name a565462cc, the squash commit of its PR on post-dogfood.

**Why.** The squash merge rewrote the branch's commits, so the cells named a commit that is not an ancestor of post-dogfood.

**Result.** Each cell names a commit on post-dogfood. No sha256 changed.

**Consequence.** The MANIFEST ancestry test holds.
