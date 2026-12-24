---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV8
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h2-perf-budget.json
supersedes: none
---

**What.** The registered bytes after card GV8. The 19 runner fixtures replayed, each exit 0 with no new call, and `make bench BENCH=gatemem` gave predictions sha256 9f24b09c as before. MANIFEST rows rerun by reproduce.py's own rerun, each byte for byte: h1-leakage, h1-audit-report, h3-erasure-receipt, h1-quint-trace-replay, h1-consent-gate, h1-gate-mutation-audit (every mutant still finds its text) and h2-perf-budget (`make perf-budget`, the parity block absent). h1-redteam was not rerun: its pinned payload data is not on this machine and ENGRAM_OFFLINE forbids the fetch.

**Why.** The plan's rule 7.

**Result.** No registered result moved; no measurement entry.

**Consequence.** h1-redteam is backlog for a machine with its data.
