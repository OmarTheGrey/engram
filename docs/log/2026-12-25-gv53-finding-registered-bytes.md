---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV53
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h1-crosswalk.json
  - research/results/h1-label-audit.json
  - research/results/h2-perf-budget.json
supersedes: none
---

**What.** The registered bytes after card GV53. The 19 runner fixtures replayed, each exit 0 with no new call, and `make bench BENCH=gatemem` gave predictions sha256 9f24b09c as before. Beside the eight data-gated rows (gv53-measurement-data-gated-rows), h1-crosswalk, h1-label-audit and h2-perf-budget (from its committed samples, since the harness gained the deadline cells) reran byte for byte; none needs fetched data.

**Why.** The plan's rule 7: the read path's build now merges its scopes' columns in pairs (same rows, same order), and the oracle reach and the snapshot's size count are test-only or cut-time paths.

**Result.** No registered result moved; GUARD_PATH unchanged. The rows were first rerun before the last edits to core, so all eleven were rerun on the final code.

**Consequence.** No measurement entry beyond the data-gated rows' reproduction.
