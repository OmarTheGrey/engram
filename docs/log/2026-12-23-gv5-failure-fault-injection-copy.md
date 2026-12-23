---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV5
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/bench/src/governance-faults/inject.ts
  - packages/core/src/index.ts
  - research/tests/test_h3_fault_injection.py
  - research/results/h3-fault-injection.json
supersedes: none
---

**What.** At merge, `uv run pytest research/tests` failed five tests of the H3 fault injection: its node script stopped with "table item_text_config may not be modified". Its `copyLog` copies every table of a log row by row into a fresh migrated log, and FTS5's shadow tables refuse a plain DELETE.

**Why.** The card's gates ran no research test, since it changed no research file; the bench copy reads every table the migrations make.

**Result.** `copyLog` leaves the text index's tables out and fills the index again from the copied items with core's `fillTextIndex`, now exported, as the migration fills it; a contentless FTS5 table returns no text to copy. The row rerun by its script gives sha256 6bfb6faa..., unchanged, and the file's seven tests pass.

**Consequence.** A table-by-table copy of a log must treat a virtual table apart.
