---
date: 2026-12-01
author: claude-agent
type: finding
card: PC3
chapter: design
pillar: research
hypothesis: H2
evidence:
  - packages/runner/src/longmemeval-probe.ts
  - research/configs/pilot-h2.json
supersedes: none
---

**What.** LongMemEval's C1 (no memory), which card PC7's goal names, is not built: the runner accepts only C2 and C5 there.

**Why.** Found while writing H2's runner configs; `LONGMEMEVAL_CONDITIONS` refuses any other condition.

**Result.** H2's design runs C2, C5 at medium and C5 at strict (`pilot-h2-medium.json`, `pilot-h2-strict.json`), and lists C1 and permissive as not run, with their reasons. One more arm costs 0.028 dollars high per question and seed.

**Consequence.** Card PC7 reports C1 as not built, or a card builds it first and the design adds it.
