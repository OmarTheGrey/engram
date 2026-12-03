---
date: 2026-12-03
author: claude-orchestrator
type: change
card: LD3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The MANIFEST rows card LD3 added or regenerated (h1-pilot-design.json, h1-crosswalk.json) now name 0fd9d736, the squash commit of its PR on main.

**Why.** The squash merge rewrote the branch's commits, so the cells named commits that are not ancestors of main.

**Result.** Each cell names a commit on main. No sha256 changed.

**Consequence.** The MANIFEST ancestry test holds.
