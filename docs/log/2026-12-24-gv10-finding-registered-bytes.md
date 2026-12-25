---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV10
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h1-leakage.json
supersedes: none
---

**What.** The registered bytes after card GV10. The 19 runner fixtures in the Makefile's RUNNER_FIXTURES replayed, each exit 0, a cassette miss being an error, so no new call; `make bench BENCH=gatemem` exit 0, predictions sha256 9f24b09c as after card GV8. No registered preset sets `sensitivity` or `purposes` (load-options.test.ts pins their parsed JSON's sha256), so every read under them runs the statements it ran before. The one row that moves is h1-leakage, by its new probes (gv10-measurement-leakage).

**Why.** The plan's rule 7.

**Result.** No registered result moved.

**Consequence.** The erasure-residue rows move with migration 21 and are the merge step's (about 40 minutes).
