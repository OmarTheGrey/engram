---
date: 2026-12-01
author: claude-agent
type: finding
card: PC3
chapter: design
pillar: research
hypothesis: H5
evidence:
  - packages/bench/src/tau2/config.ts
  - research/configs/pilot-design.json
supersedes: none
---

**What.** No runner config is written for H5: tau2 runs through `make bench`, whose config is a pipeline config with no count, not through `make run`.

**Why.** The card asks for one runner config per pilot, counted by `COUNT=1`; for tau2 that needs the harness card H5P names.

**Result.** The design holds H5's 20 drawn airline test task ids in seeded order and the split file's sha256; the harness card's evaluation config names them.

**Consequence.** Card PC9 and the harness card carry the count.
