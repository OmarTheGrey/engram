---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** Card GV8 rebased onto post-dogfood after cards GV32 and GV6. Two files conflicted. In read.ts, card GV6 had moved the read's decision out of readOnce's transaction into decideRead, which a batch of guards runs in a read snapshot; card GV8's two changes (the withhold rows sought by the persons in reach, and the lineage lookup bounded by the reader's live items) and its review's comment were carried into decideRead unchanged, and the removed withheldAt stays removed. In the latency harness, card GV6's durability override and card GV8's parity flags and hidden counts were both kept.

**Why.** Each side's intent holds: the statements are reads, so running them in a snapshot changes nothing in what they touch.

**Result.** No logic changed beyond placement; the card's acceptance, the invariants, lint, lint-docs and api-check pass on the rebased head.

**Consequence.** Card GV8 merges in this pull request.
