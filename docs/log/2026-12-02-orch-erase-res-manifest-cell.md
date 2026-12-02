---
date: 2026-12-02
author: claude-orchestrator
type: change
card: ERASE-RES
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The MANIFEST rows card ERASE-RES added or regenerated (h3-erasure-residue.json, h3-erasure-residue-shred.json, h1-quint-trace-replay.json) now name 98f91954, the squash commit of its PR on main.

**Why.** The squash merge rewrote the branch's commits, so the cells named commits that are not ancestors of main.

**Result.** Each cell names a commit on main. No sha256 changed.

**Consequence.** The MANIFEST ancestry test holds.
