---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV21
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The MANIFEST rows card GV21 added or regenerated (h1-crosswalk.json, h3-erasure-residue.json, h3-erasure-residue-shred.json) now name 4c3847af1, the squash commit of its PR on post-dogfood.

**Why.** The squash merge rewrote the branch's commits, so the cells named commits that are not ancestors of post-dogfood.

**Result.** Each cell names a commit on post-dogfood. No sha256 changed.

**Consequence.** The MANIFEST ancestry test holds.
