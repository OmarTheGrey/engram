---
date: 2026-12-13
author: claude-orchestrator
type: change
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The MANIFEST rows card PC11 added or regenerated (h1-pilot-design.json, h4-power-one-seed.json) now name 4ff03db2c, the squash commit of its PR on post-dogfood.

**Why.** The squash merge rewrote the branch's commits, so the cells named commits that are not ancestors of post-dogfood.

**Result.** Each cell names a commit on post-dogfood. No sha256 changed.

**Consequence.** The MANIFEST ancestry test holds.
