---
date: 2026-12-02
author: claude-orchestrator
type: failure
card: E9.9b
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/log/2026-12-01-e9-9b-measurement-registered-bytes-unchanged.md
  - docs/log/2026-12-02-e9-9b-measurement-audit-unchanged-after-fixes.md
  - docs/research/results.md
supersedes: none
---

**What.** After card E9.9b merged (#207), two research tests failed on main: the log consolidation (E9.9b's two measurement entries named their configs only inside commands, and the first cited four rows without their configs) and the register check (the register did not list the new entries).

**Why.** The card's gates ran the core project, the invariants and the two lints, but not the research suite, which checks every measurement entry against MANIFEST.

**Result.** Each entry's evidence now lists the configs MANIFEST names for its rows; the register, the results page and the thesis drafts are regenerated. The research suite passes (1177 passed, 1 skipped) and `make lint-docs` passes. No sha256 changed.

**Consequence.** A card that adds a measurement entry runs the research suite before merge, whatever packages it touched.
