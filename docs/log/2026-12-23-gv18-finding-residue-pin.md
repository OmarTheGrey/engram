---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_h3_erasure_residue.py
  - packages/core/src/db/migrate.ts
supersedes: none
---

**What.** Migration 16 (15 before the rebase over GV4) adds two side tables, so the two erasure-residue rows' `searched.log-other` moves by 20 and the migration-count pin in `research/tests/test_h3_erasure_residue.py` fails on this branch.

**Why.** The round's addendum leaves both rows (about 40 minutes) and the pin to the merge step, which regenerates them at its final rebase.

**Result.** Not regenerated here, by design; the rest of the research tests are unaffected. The gate mutation audit row (card X16) applies every mutant once against the new `chain.ts` and `verify.ts` (checked), but its rerun is a long run and is in the backlog.

**Consequence.** The merge step regenerates `h3-erasure-residue.json` and `h3-erasure-residue-shred.json` and moves the pin.
