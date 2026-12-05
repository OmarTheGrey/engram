---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW61
chapter: results
pillar: plane
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - fixtures/mutants
supersedes: none
---

**What.** The independent review of card TW61 reran, on the rebased branch, seven MANIFEST rows by their scripts and found each sha256 equal, found the zero-call replays equal, ran the gate mutation audit's mutants, and ran card TW5's property on this branch: `ENGRAM_DELEGATION_SEED=987654` with path `87:4:0:1:8:8:10:14:15:15:17:20:21:24:3:1:18:21:17:17:17:17:11:11:11:11` passes, and seed 31337 passes over 900 runs.

**Why.** To check that the card moves no registered byte and closes the counterexample.

**Result.** No finding endangered the thesis: with no floor a write is byte for byte main's. Eight findings to fix, closed by the review fix pass (its `change` entry).

**Consequence.** The fix pass reran the same 28 rows itself on its final branch.
