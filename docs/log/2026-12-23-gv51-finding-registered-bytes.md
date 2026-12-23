---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h3-erasure-receipt.json
  - research/results/h1-audit-report.json
  - research/results/h1-leakage.json
supersedes: none
---

**What.** The registered bytes after card GV51. Three MANIFEST rows its change could move, rerun each by its script through reproduce.py's own rerun: h3-erasure-receipt.json, h1-audit-report.json and h1-leakage.json, each byte for byte. The nineteen runner fixtures replayed and `make bench BENCH=gatemem` on the rebased head: zero new calls, each exit 0, the bench's predictions sha256 9f24b09c as before. Every mutant of the gate mutation audit still finds its text once in its file.

**Why.** The plan's rule 7. The guard's changes act only with candidates or on the text index, neither in a registered config; the receipt's only on a log whose events predate its chain, which no fixture log is.

**Result.** No registered result moved.

**Consequence.** No measurement entry from this card.
