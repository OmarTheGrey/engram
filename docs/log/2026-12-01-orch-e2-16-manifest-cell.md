---
date: 2026-12-01
author: claude-orchestrator
type: change
card: E2.16
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The MANIFEST rows card E2.16 added or regenerated (h1-secret-guard.json, h3-erasure-residue.json) now name f9d6fd6e, the squash commit of its PR on main.

**Why.** The squash merge rewrote the branch's commits, so the cells named commits that are not ancestors of main.

**Result.** Each cell names a commit on main. No sha256 changed.

**Consequence.** The MANIFEST ancestry test holds.
