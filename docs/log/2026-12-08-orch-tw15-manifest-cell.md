---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW15
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The MANIFEST rows card TW15 added or regenerated (h1-crosswalk.json) now name edcfabd4, the squash commit of its PR on post-dogfood.

**Why.** The squash merge rewrote the branch's commits, so the cells named commits that are not ancestors of post-dogfood.

**Result.** Each cell names a commit on post-dogfood. No sha256 changed.

**Consequence.** The MANIFEST ancestry test holds.
