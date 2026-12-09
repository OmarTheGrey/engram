---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW24
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The MANIFEST rows card TW24 added or regenerated (h1-leakage.json) now name ae577742, the squash commit of its PR on post-dogfood.

**Why.** The squash merge rewrote the branch's commits, so the cells named commits that are not ancestors of post-dogfood.

**Result.** Each cell names a commit on post-dogfood. No sha256 changed.

**Consequence.** The MANIFEST ancestry test holds.
