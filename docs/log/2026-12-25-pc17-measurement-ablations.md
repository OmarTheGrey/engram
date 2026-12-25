---
date: 2026-12-25
author: claude-orchestrator
type: measurement
card: PC17
chapter: results
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-ablations.json
  - research/configs/ablations.json
  - research/scripts/ablations.py
supersedes: none
---

**What.** T11's answers half, on the team-memory benchmark's test split. The latency half says `not measured`.

**Why.** Experiment E9, an estimate that decides nothing.

**Result.** The index, the snapshot, the batch and a deadline not reached change no answer. Without clearance nearly every fact withheld for clearance enters the context; with it, only facts their askers own. Against the guard: a copied fact reaches its asker on nearly every copied probe, in every arm, by a copy held in a scope the asker reads at a lower label; no asker owns the copy. A filter after the rank gives hidden items a large share of the slots and leaves many more askers with nothing, yet loses few permitted facts.

**Consequence.** No mechanism ablated here keeps a copy back. The copied count and the askers given nothing were added after the split was read. Nothing here is a timing.
