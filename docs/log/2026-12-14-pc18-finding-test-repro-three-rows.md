---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: PC18
chapter: limitations
pillar: research
hypothesis: H3
evidence:
  - "make test-repro"
  - research/results/h3-erasure-residue.json
  - research/results/h1-gate-mutation-audit.json
supersedes: none
---

**What.** `make test-repro` on this branch: 41 of 44 rows reproduce, every row this card's code could reach among them (the interval coverage, the arms' cost, the power and Holm-level rows). Three do not, none of them reading this card's files.

**Why.** h3-erasure-residue regenerates to sha256 85cfb1b2... twice, alone too: its plane logs count 20 more `log-other` rows than the committed file (260 against 240), a change in core since its row's commit 5e154e80 (GV1, TW18 and TW62 touched core since); this card changes no core, adapter or plane code. h3-erasure-residue-shred stopped on EBUSY removing an embedded Postgres folder, and gate-mutation-audit's I7 baseline on an unhandled error, both while other agents loaded the machine.

**Result.** The residue row's drift belongs to the base branch; the other two are rerun alone in this card's report.

**Consequence.** The orchestrating session reruns h3-erasure-residue by its script on post-dogfood.
