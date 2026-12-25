---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: PC17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-ablations.json
  - research/results/gv-rls-baseline.json
  - research/configs/ablations.json
  - research/tests/test_ablations.py
supersedes: none
---

**What.** Two rows give the same guard two figures on copied facts: 136 of 138 here, 138 of 138 in card GV46's baseline.

**Why.** The cap. It is 10 items here, the guard's default, and 20 there. Asked again at a cap of 100, the guard ranks the two copies this row misses at places 11 and 12. At 20 it gives all 138.

**Result.** The other kinds move the same way: 182 audience probes of 187 at 10 and all at 20, 1,654 permitted facts of 1,709 at 10 and 1,690 at 20, which is card GV46's count of missed ones. The note, the claims and the register say so, and a test holds the two rows to each other.

**Consequence.** A copied fact missing at a small cap is crowded out, not kept back: the higher figure is the truer one of the guard.
