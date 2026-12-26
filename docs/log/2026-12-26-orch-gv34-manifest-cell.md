---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV34
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The MANIFEST rows card GV34 added or regenerated (h1-leakage.json, gv-ablations.json, gv-rls-baseline.json) now name 5f6173bc0, the squash commit of its PR on post-dogfood.

**Why.** The squash merge rewrote the branch's commits, so the cells named commits that are not ancestors of post-dogfood.

**Result.** Each cell names a commit on post-dogfood. No sha256 changed.

**Consequence.** The MANIFEST ancestry test holds.
