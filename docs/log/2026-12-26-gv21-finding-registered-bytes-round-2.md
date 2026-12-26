---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - docs/log/2026-12-26-gv21-measurement-erasure-residue.md
  - docs/log/2026-12-26-gv21-failure-suites-under-load-round-2.md
supersedes: docs/log/2026-12-26-gv21-finding-registered-bytes-round-1.md
---

**What.** The registered bytes after card GV21's last review. Twenty MANIFEST rows rerun by their scripts at a971b5dcf: each as committed.

**Why.** The card edits code the pilots ran.

**Result.** h1-leakage and gv-ablations moved by card GV34's changes alone, 0 leaks and no ablation figure moved. Both residue rows moved by migration 22. h1-gate-mutation-audit stopped at its 900 second limit on a loaded machine after 33 of 37 mutants, 31 killed and the two known survivors; its committed result stands. The mutant that stopped it takes as long without this card.

**Consequence.** Not run on the final code: the fixture replays and GateMem, which last passed at 7d7d97f60, before the last two reviews' fixes, and the second half of pytest. The lead ended reruns; the whole suites run once on the merged head.
