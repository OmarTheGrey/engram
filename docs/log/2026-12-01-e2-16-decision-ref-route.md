---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.16
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/scripts/secret_guard.py
  - packages/core/scripts/secret-guard.ts
  - research/results/h1-secret-guard.json
supersedes: none
---

**What.** The secret-guard result's ref route reuses the synthetic and identifier texts already drawn, each written as a new item's ref beside content that holds nothing, and judges it with the gate's own `contentGuard` under both guards in block; every earlier key of the result is kept as it was.

**Why.** No new draw from the seeded generator, so the existing sets keep their bytes; judging at the stage, not with `scan`, shows the ref is read at the gate, which is the card's claim. The benign corpus is not rerun as refs: its paragraphs are not refs.

**Result.** Ref route 1,200 of 1,200 at the expected outcome; identifiers 0 of 900 flagged.

**Consequence.** A benign-ref false-positive set (refs the surfaces write) is left for later, if wanted.
