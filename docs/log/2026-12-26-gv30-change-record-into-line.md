---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV30
chapter: design
pillar: govern
hypothesis: none
evidence:
  - README.md
  - CHANGELOG.md
  - docs/features.md
  - docs/research/deck-facts.md
  - docs/research/positioning.md
  - docs/glossary.md
  - docs/compliance/iso42001-soc2.md
  - research/configs/claims.json
  - research/tests/test_record_figures.py
  - packages/cli/test/tool-counts.test.ts
supersedes: none
---

**What.** Card GV30. The README is short and about Engram Govern alone; the changelog and the feature list have files of their own. New: the deck's facts, a page beside ISO/IEC 42001 Annex A and the SOC 2 common criteria, sixteen ledger claims, three crosswalk rows, the guard's words in the glossary, Govern's place in the positioning.

**Why.** Every public sentence has to say what is built and measured, at its tier.

**Result.** The ledger check and the figures test failed first, then pass. Pilot-run code edited: none. Registered bytes: no code changed; `research/results/h1-crosswalk.json` moves for its new rows (its own entry), and `h2-perf-budget.json` was rerun after two sentences of its config changed and is the same file.

**Consequence.** A result that moves fails `test_record_figures.py` with the sentence that has to follow it.
