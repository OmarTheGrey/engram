---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/cost-table.json
  - research/tests/test_run_limits.py
  - research/configs/h1-gatemem.json
  - docs/research/preregistration.md
supersedes: none
---

**What.** The confirmatory design's cost table, its list-to-catalogue ratios and the registered runs' ceilings stay as computed for V4 Pro; the registered configs are still repinned to Flash at `deepinfra/fp8`. The orchestrating session's choice.

**Why.** The confirmatory study is not run (ADR 0054), and its cost table compares the candidates of 2026-11-20 at that day's prices; recomputing it would rewrite that record. The registered configs must pin M1 as the Models table names it, since the runner refuses a live run on a model its pin was not chosen for.

**Result.** The pre-registration says the figures are V4 Pro's and that a confirmatory run on Flash recomputes them first. The four cost rows rerun byte for byte.

**Consequence.** A registered config's `spend_ceiling_usd` is V4 Pro's ledger figure; the programme-wide cap still counts Flash at its true price.
