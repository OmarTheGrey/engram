---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV34
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h1-leakage.json
  - Makefile
supersedes: docs/log/2026-12-25-gv34-finding-registered-bytes.md
---

**What.** The registered bytes after the first review's fix, which edits the read path again. The 19 runner fixtures in the Makefile's RUNNER_FIXTURES replayed, each exit 0, a cassette miss being an error, so no new call; `make bench BENCH=gatemem` exit 0. Without an audience the resolution never runs, the reach is asked as before, and no statement is added.

**Why.** The plan's rule 7, and the card's Guard field.

**Result.** No registered result moved. Two unregistered rows moved: h1-leakage by its probes, and gv-rls-baseline by two sentences of its config (gv34-measurement-rls-row).

**Consequence.** No migration, so the erasure-residue rows and the pin stay as they are.
