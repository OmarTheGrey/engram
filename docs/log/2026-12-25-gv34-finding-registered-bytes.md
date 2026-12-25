---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV34
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h1-leakage.json
supersedes: none
---

**What.** The registered bytes after card GV34. The 19 runner fixtures in the Makefile's RUNNER_FIXTURES replayed, each exit 0, a cassette miss being an error, so no new call; `make bench BENCH=gatemem` exit 0. No registered run calls the guard and no preset has an audience option: `audienceFilter` is undefined without one, so a read composes the predicate it composed before and its reason has no new clause (audience.test.ts holds an empty audience to the guard without one byte for byte). The one row that moves is h1-leakage, by its new probes (gv34-measurement-leakage).

**Why.** The plan's rule 7, and the card's Guard field.

**Result.** No registered result moved.

**Consequence.** The card adds no migration, so the erasure-residue rows and the pin stay as they are.
