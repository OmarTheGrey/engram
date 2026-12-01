---
date: 2026-12-01
author: claude-orchestrator
type: change
card: L10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The MANIFEST rows card L10 added or regenerated (h3-lint-floor.json, h3-l9-grounding.json, h2-cost-table.json, h1-pilot-design.json) now name c2f7978d, the squash commit of its PR on main.

**Why.** The squash merge rewrote the branch's commits, so the cells named commits that are not ancestors of main.

**Result.** Each cell names a commit on main. No sha256 changed.

**Consequence.** The MANIFEST ancestry test holds.
