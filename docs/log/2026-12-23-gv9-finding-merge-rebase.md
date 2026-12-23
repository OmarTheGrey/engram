---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/test/db/schema-v2.test.ts
  - packages/core/test/unit/plane/digest-refill.test.ts
  - packages/core/test/unit/plane/indexed-projection.test.ts
  - research/tests/test_h3_erasure_residue.py
  - research/results/h3-erasure-receipt.json
  - research/results/h1-audit-report.json
supersedes: none
---

**What.** The merge rebased the card onto post-dogfood df6a5bed0, where card GV5 had taken migration 16 for the text index, so the label's projection columns are migration 17.

**Why.** Three files conflicted on the first schema commit: the migration list and the two tests that pin the ids a log made before migration 14 takes.

**Result.** Each kept both sides and no logic changed: both migrations stand, GV9's renumbered to 17, and the comments name GV5's 16 and GV9's 17. Every other file merged without conflict, among them events.ts `project`, which now writes the label columns and the text index, and projection verify, which compares both. The 13 nearest core files passed (261 tests) before the renumber was committed; on the rebased head erasure_receipt.py reproduces 1c595a12 and audit_report.py d5038406, byte for byte.

**Consequence.** The next migration is 18; the residue pin moves to 17.