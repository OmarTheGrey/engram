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

**What.** `make test-repro` here: 41 of 44 rows reproduce, among them every row this card's code could reach (interval coverage, arms' cost, power). Three do not, none reading this card's files.

**Why.** h3-erasure-residue regenerates to sha256 85cfb1b2... twice, alone too: its plane logs count 20 more `log-other` rows than the committed file (260 against 240), a change in core since its row's commit 5e154e80 (GV1, TW18 and TW62 touched core since); this card changes no core, adapter or plane code. h3-erasure-residue-shred stopped on EBUSY removing an embedded Postgres folder, and gate-mutation-audit's I7 baseline on an unhandled error, both while other agents loaded the machine.

**Result.** Rerun alone, gate-mutation-audit reproduces its sha256 (1dca01a6...), and the shred row runs but drifts as the first does (28b2580d..., only `log-other` and the outcomes hash differ): both residue rows' drift belongs to the base branch.

**Consequence.** The orchestrating session reruns both residue rows by their script on post-dogfood.
