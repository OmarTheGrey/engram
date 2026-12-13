---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC12
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/scripts/pilot_design.py
  - research/configs/pilot-h4-gemma-4-31b.json
  - research/configs/pilot-h1-gatemem.json
  - research/configs/interim/manifest.json
supersedes: docs/log/2026-12-13-pc12-finding-h4-draw-is-its-own-stream.md
---

**What.** H4's draw is H1's seeded order restricted to H4's checkpoint kinds (`research/scripts/pilot_design.py`, the line that keeps the parent order's items of the kinds H4 reads), not a seeded stream of its own as the superseded entry said. All 761 H4 items keep H1's relative order; H4's first 100 reach position 148 of H1's, and 67 of them are among H1's first 100.

**Why.** The review read the script; the superseded entry inferred a separate stream from the overlap alone.

**Result.** ADR 0054's PC12 amendment, the evaluation plan's section 8 and the manifest's note say so. The overlap, the 33 new sessions of Gemma 4 31B's H4 column and its replay of the 67 shared ones are unchanged.

**Consequence.** None for the configs or the counts.
