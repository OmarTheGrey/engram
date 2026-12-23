---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV47
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
  - research/configs/judge-check-table.json
  - research/configs/judge-check-table-fixture.json
  - research/configs/judge-check-source-fixture.json
supersedes: none
---

**What.** The judge check joins the freeze: its script, its two table configs and the runner half (`packages/runner/src/judge-check.ts`, with every file it imports) are covered, and `make judge-check` is a thesis target. The analysis settings live in their own table configs; of the runner config only the run checked, the draw, the second judge and its seed (`#draw`) are frozen, so card PC19 may set its cap without a deviation. The runner half imports neither the session runner nor the probe; make run replays a pipeline source. A source fixture of its own (nine checkpoints, three a kind, C2 to C5, two seeds) feeds the fixture.

**Why.** The card's amendment: this arm's analysis code is fixed and its sha256 recorded before its first call. A cap is not analysis, and a smaller graph moves the freeze less often.

**Result.** test_freeze.py covers both graphs.

**Consequence.** Card PC19 caps the run freely.
