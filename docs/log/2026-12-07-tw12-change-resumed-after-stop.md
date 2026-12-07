---
date: 2026-12-07
author: claude-orchestrator
type: change
card: TW12
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/__frames__/confirm-remove-120x40-ascii.txt
  - research/results/MANIFEST.md
  - research/scripts/gate_mutation_audit.py
supersedes: none
---

**What.** Card TW12 resumed after the lead's stop of 2026-12-06, which killed its runs and left its uncommitted work in a WIP commit (a7478b4f).

**Why.** The gates had not finished.

**Result.** The WIP commit holds what was intended: six log entries cut to 150 words, a failure entry, and the eight `confirm-remove` TUI frames, regenerated on purpose since the grants screen behind that dialog now draws the "Grant a facet" row. Main was still at 29e8f5db, so no rebase moved anything. `h1-gate-mutation-audit` rerun on the committed tree: sha256 1dca01a6..., as MANIFEST.

**Consequence.** The final gates were rerun one at a time.
