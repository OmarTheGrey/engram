---
date: 2026-12-26
author: claude-orchestrator
type: change
card: PC17
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - docs/tasks/PC17.md
supersedes: none
---

**What.** The MANIFEST rows card PC17 added or regenerated (gv-ablations.json) now name 3ee8126ab, the squash commit of its PR on post-dogfood.

**Why.** The squash merge rewrote the branch's commits, so the cells named commits that are not ancestors of post-dogfood.

**Result.** Each cell names a commit on post-dogfood. No sha256 changed. The card's status line and its row in the roadmap say merged.

**Consequence.** The MANIFEST ancestry test holds.
